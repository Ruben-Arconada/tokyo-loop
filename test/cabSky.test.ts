import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { installRecordingDocument } from './support/recordingCanvas.ts'

// ————————————————————————————————————————————————————————————————
// D3-2 — the cab tells the hour: the horizon's warmth in the room multiplier
// that already exists (design meeting 3). What has to stay true:
//   · without `?cabsky=on` (the default since integration) it is the release candidate's multiplier, float for float;
//   · only chroma moves: the multiplier's luma is the same (±0.5 %) at every
//     hour, in the tunnel, in winter and in the cold night (Lena, Yui);
//   · the lean is ≤ 0.12, ΔE ≤ 6 on the room's own surfaces, ≤ 0.036 at full
//     night (Haruto c) and exactly zero underground (Haruto b);
//   · the uguisu lining, as drawn, never turns more than 10° of hue (Yui 2);
//   · it is gone at a clear midday (Aiko 1) and warm against a warm sky,
//     never grey or cold (Aiko 2, Yui 1): the horizon arrives in the linear
//     working space the room's `color` is in, and is mixed there (Marco 1);
//   · it reads the tunnelFactor Game hands the audio, with no copy or curve
//     of its own (Diego 1), allocates nothing per frame (Marco 2, Diego 3),
//     depends on no heading (Haruto a) and never reaches the HUD (Lena 3).
// ————————————————————————————————————————————————————————————————

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (error) {
    if (/^\\.\\.?\\//.test(specifier) && !/\\.[cm]?[jt]s$/.test(specifier)) return next(specifier + '.ts', context)
    throw error
  }
}`),
)
installRecordingDocument()
const { CAB_LINING, CAB_SKY, cabRoomMultiplier } = await import('../src/game/CabInterior.ts')

/** The horizon as DayNightCycle.horizonColor gave it in the browser (nagoya, spring, clear), linear. */
const HORIZON: [string, [number, number, number], number][] = [
  ['07:30', [0.987, 0.71, 0.395], 0],
  ['10:30', [0.626, 0.76, 0.885], 0],
  ['12:00', [0.545, 0.701, 0.885], 0],
  ['13:00', [0.491, 0.662, 0.885], 0],
  ['16:00', [0.844, 0.733, 0.583], 0],
  ['17:30', [1, 0.15, 0.012], 0],
  ['18:18', [0.687, 0.051, 0.012], 1],
  ['18:45', [0.153, 0.212, 0.539], 1],
  ['21:30', [0.007, 0.011, 0.038], 1],
]

/** The release candidate's expression, verbatim from acc8b64's CabInterior.update. */
function legacy(nightFactor: number, tunnelFactor: number, coldOutside: number) {
  const dark = Math.max(nightFactor, tunnelFactor)
  const room = 1 - dark * 0.55
  const cozy = coldOutside * (0.55 + 0.45 * dark)
  return [Math.min(1.12, room * (1 + cozy * 0.13)), room * (1 - dark * 0.07 - cozy * 0.02), room * (1 - dark * 0.2 - cozy * 0.22)]
}

const luma = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
const lab = (r: number, g: number, b: number) => {
  const X = 0.4124 * r + 0.3576 * g + 0.1805 * b
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const Z = 0.0193 * r + 0.1192 * g + 0.9505 * b
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f(X / 0.95047)
  const fy = f(Y)
  const fz = f(Z / 1.08883)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}
/** The room's own surfaces, linear, before the multiplier: the lit header (shell texture × tint × the bake's lip) and the desk. */
const SURFACES = {
  header: new THREE.Color('#272c28').multiply(new THREE.Color(0xdfe6df)).multiplyScalar(0.872 * 1.4),
  desk: new THREE.Color('#3d4440').multiplyScalar(0.97),
}
const sweep = () => {
  const out: { label: string; s: { nightFactor: number; tunnelFactor: number; coldOutside: number; skyTint: THREE.Color } }[] = []
  for (const [label, rgb, night] of HORIZON) {
    for (const tunnelFactor of [0, 0.3, 1]) {
      for (const coldOutside of [0, 1, 1.35]) {
        out.push({ label: `${label} tunnel ${tunnelFactor} cold ${coldOutside}`, s: { nightFactor: night, tunnelFactor, coldOutside, skyTint: new THREE.Color(rgb[0], rgb[1], rgb[2]) } })
      }
    }
  }
  return out
}

test('cabsky=off: the release candidate multiplier, float for float', () => {
  for (const { label, s } of sweep()) {
    const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
    const [r, g, b] = legacy(s.nightFactor, s.tunnelFactor, s.coldOutside)
    assert.ok(off.r === r && off.g === g && off.b === b, label)
    // No sky handed in is the same as the fuse off.
    const none = cabRoomMultiplier({ ...s, skyTint: undefined }, true, { r: 0, g: 0, b: 0 })
    assert.ok(none.r === r && none.g === g && none.b === b, label)
  }
})

test('only chroma: the luma of the multiplier is the same (±0.5 %) at every hour, in the tunnel, in winter and at night', () => {
  for (const { label, s } of sweep()) {
    const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
    const on = cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 })
    assert.ok(Math.abs(luma(on) / luma(off) - 1) <= 0.005, `${label}: luma ${luma(on)} vs ${luma(off)}`)
  }
})

test('the lean: ≤ 0.12, ΔE ≤ 6 on the room, ≤ 0.036 at full night, zero underground, gone at a clear noon', () => {
  assert.ok(CAB_SKY.mix <= 0.12)
  assert.ok(CAB_SKY.mix * (1 - CAB_SKY.nightKeep) <= 0.036 + 1e-12, 'Haruto (c)')
  for (const { label, s } of sweep()) {
    const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
    const on = cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 })
    for (const [name, c] of Object.entries(SURFACES)) {
      const a = lab(c.r * off.r, c.g * off.g, c.b * off.b)
      const b = lab(c.r * on.r, c.g * on.g, c.b * on.b)
      const dE = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      assert.ok(dE <= 6, `${label} ${name}: ΔE ${dE.toFixed(2)}`)
    }
    if (s.tunnelFactor === 1) assert.deepEqual(on, off, `${label}: no sky underground`)
  }
  for (const label of ['10:30', '12:00', '13:00']) {
    const [, rgb] = HORIZON.find((h) => h[0] === label)!
    const s = { nightFactor: 0, tunnelFactor: 0, coldOutside: 0, skyTint: new THREE.Color(...rgb) }
    assert.deepEqual(cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 }), cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 }), `${label} is neutral`)
  }
})

test('a warm sky gives a warm room, never a grey or a cold one — mixed in the linear space the materials use', () => {
  for (const label of ['07:30', '17:30']) {
    const [, rgb] = HORIZON.find((h) => h[0] === label)!
    const s = { nightFactor: 0, tunnelFactor: 0, coldOutside: 0, skyTint: new THREE.Color(...rgb) }
    const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
    const on = cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 })
    assert.ok(on.r / on.b > (off.r / off.b) * 1.05, `${label}: warmer than off`)
  }
  // THREE.Color(hex) converts to the linear working space, and so does every
  // keyframe the horizon is blended from (DayNightCycle's C()): mixing them
  // as they come is mixing in one space.
  assert.equal(THREE.ColorManagement.workingColorSpace, THREE.LinearSRGBColorSpace)
  const sunset = new THREE.Color(0xff6c1c)
  assert.ok(sunset.g < 0.2, 'the 17:30 keyframe arrives linear, not as sRGB bytes')
})

test('the chroma is capped after winter: a blizzard sunset is no further from grey than the cap or winter alone', () => {
  const [, rgb] = HORIZON.find((h) => h[0] === '17:30')!
  for (const cold of [0, 1, 1.35]) {
    const s = { nightFactor: 0, tunnelFactor: 0, coldOutside: cold, skyTint: new THREE.Color(...rgb) }
    const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
    const on = cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 })
    const dev = (c: { r: number; g: number; b: number }) => {
      const l = luma(c)
      return Math.hypot(c.r / l - 1, c.g / l - 1, c.b / l - 1)
    }
    assert.ok(dev(on) <= Math.max(CAB_SKY.chroma, dev(off)) + 1e-9, `cold ${cold}`)
  }
})

test('heading-free and stateless: the same state gives the same multiplier, whatever came before', () => {
  const s = { nightFactor: 0, tunnelFactor: 0, coldOutside: 0, skyTint: new THREE.Color(1, 0.15, 0.012) }
  const a = { ...cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 }) }
  cabRoomMultiplier({ ...s, tunnelFactor: 1 }, true, { r: 0, g: 0, b: 0 })
  assert.deepEqual(cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 }), a)
  // Its inputs are the state's night, tunnel, cold and horizon: no heading, no sun direction.
  assert.equal(cabRoomMultiplier.length, 3)
})

test("the audio's tunnelFactor, read where Game hands it over; nothing allocated per frame; nothing reaches the HUD", () => {
  const cab = readFileSync(new URL('../src/game/CabInterior.ts', import.meta.url), 'utf8')
  const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  const update = cab.slice(cab.indexOf('  update(dt: number, s: CabInstrumentState) {'), cab.indexOf('  dispose() {'))
  const room = cab.slice(cab.indexOf('export function cabRoomMultiplier('), cab.indexOf('/** cabRoomMultiplier\'s output'))
  // The cab keeps no tunnel value of its own: no field, no easing.
  assert.ok(!/this\.\w*[tT]unnel/.test(cab), 'CabInterior stores a tunnel value')
  assert.ok(/s\.tunnelFactor/.test(room), 'the lean reads the tunnelFactor it is handed')
  // The listener follows the eye in the tracking and platform views.
  // The cab itself always remains on the train.
  const literal = game.slice(game.indexOf('this.cab.update(dt, {'), game.indexOf('})', game.indexOf('this.cab.update(dt, {')))
  assert.match(literal, /tunnelFactor: this\.tunnelF,/)
  assert.match(literal, /skyTint: this\.dayNight\.horizonColor,/)
  assert.match(game, /this\.viewTunnelF = this\.cameraMode === 'cab' \? this\.tunnelF : this\.track\.tunnelAmountAt\(viewT\)/)
  assert.match(game, /orbitProgress\(this\.track, drawnT, this\.extYaw\)/)
  assert.match(game, /audio\.setTunnel\(this\.viewTunnelF\)/)
  // No allocation in the per-frame path.
  for (const body of [update, room]) {
    assert.ok(!/new [A-Z]/.test(body.replace(/\/\/.*$/gm, '')), 'allocates with new')
    assert.ok(!/\.clone\(/.test(body), 'clones')
  }
  // Lena (2): only the lining takes the hour; what the instruments are read
  // against (desk, binnacle, frames, handles, printed planes) keeps the
  // luma-only term, so their contrast cannot move under any colour vision.
  assert.deepEqual(cab.match(/this\.skyMats\.push\([^)]*\)/g), ['this.skyMats.push(shellMat)'])
  // Lena (3): the HUD never reads the sky tint.
  for (const f of ['UI.ts', 'hudCruise.ts', 'Controls.ts']) assert.ok(!readFileSync(new URL(`../src/ui/${f}`, import.meta.url), 'utf8').includes('skyTint'), f)
})

test("Yui (2): the uguisu lining never turns more than 10° of hue, at any hour, cold or not", () => {
  const hue = (c: number[]) => (Math.atan2(c[2], c[1]) * 180) / Math.PI
  const L = CAB_LINING
  for (const { label, s } of sweep()) {
    const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
    const on = cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 })
    const a = hue(lab(L.r * off.r, L.g * off.g, L.b * off.b))
    const b = hue(lab(L.r * on.r, L.g * on.g, L.b * on.b))
    const d = Math.abs(a - b) % 360
    assert.ok(Math.min(d, 360 - d) <= CAB_SKY.hueMax + 1e-6, `${label}: the lining turned ${Math.min(d, 360 - d).toFixed(1)}°`)
  }
  // The lining is the shell's texture base × its tint, linear.
  const c = new THREE.Color('#272c28').multiply(new THREE.Color(0xdfe6df))
  assert.deepEqual([L.r, L.g, L.b], [c.r, c.g, c.b])
  // Reported, not asserted — the gate this package does NOT pass: inside 10°
  // of hue the sunset lean on the lit header stays near ΔE 1, under the 3
  // Aiko (1) asks for. The two conditions cannot both hold on a lining of so
  // little chroma; the panel has to choose.
  const [, rgb] = HORIZON.find((h) => h[0] === '17:30')!
  const s = { nightFactor: 0, tunnelFactor: 0, coldOutside: 0, skyTint: new THREE.Color(...rgb) }
  const off = cabRoomMultiplier(s, false, { r: 0, g: 0, b: 0 })
  const on = cabRoomMultiplier(s, true, { r: 0, g: 0, b: 0 })
  const h = SURFACES.header
  const a = lab(h.r * off.r, h.g * off.g, h.b * off.b)
  const b = lab(h.r * on.r, h.g * on.g, h.b * on.b)
  console.log(`17:30 header ΔE ${Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]).toFixed(2)} (Aiko asks 3–6)`)
})
