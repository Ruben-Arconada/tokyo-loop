import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { installRecordingDocument, type RecordingCanvas } from './support/recordingCanvas.ts'
import {
  BAKE_KIND,
  CAB_BAKE,
  HIDDEN_FACE,
  bakeCabLight,
  cabApertures,
  luma709,
  shadeLegacy,
  vertexAreas,
  vertexViewWeights,
} from '../src/game/cabBake.ts'
import { CAB0212_BUDGET, enforceCab0212Budget } from '../src/game/cab0212Contract.ts'
import { CabDriver } from '../src/game/CabDriver.ts'
import { SeatedDriver } from '../src/game/SeatedDriver.ts'
import { ExteriorDriver } from '../src/game/ExteriorDriver.ts'
import { CAB_FIT } from '../src/game/cabDimensions.ts'
import { collectWarmUnits } from '../src/game/warmup.ts'
import { CAB_OFFSET, CAR_OFFSETS } from '../src/game/TrainConsist.ts'

// ————————————————————————————————————————————————————————————————
// D3-1 — the cab lit by its own windows (design meeting 3).
//
// What has to stay true, and why each check is here:
//   · `?cabbake=legacy&cabceil=legacy` is the release candidate's cab BYTE
//     FOR BYTE: every position, normal, uv, colour and index (Sam, Marco).
//   · the contract cab0212 holds with the fuses on and off: 20 draws,
//     ≤ 3 462 triangles, 10 textures, 0 lights, unlit (Marco).
//   · the bake only REDISTRIBUTES light: each mesh's AREA-weighted mean luma
//     is the legacy one within 2 % (as signed), and so is the forward
//     picture's within 3 %; each vertex stays inside [0.75, 1.35] × legacy —
//     the header alone in CAB_BAKE's open band (Aiko 1) — so no wall the
//     driver turns to goes dark; the 防眩 desk top never passes 1.15 × legacy
//     (Haruto b); instrument faces are held at legacy (Lena); and no vertex
//     changes hue (Lena, colour-blind gate).
//   · the room is the shared constants and nothing else, both side windows
//     mirrored (Haruto c), and the bake is told nothing about the hour, the
//     night or the tunnel (Diego).
//
// Building the real cab needs two things node lacks. A `document` that hands
// out canvases: the recording one, which also swaps sin/cos for portable
// arithmetic so the pinned digest is the same on the arm64 laptop and the x64
// CI runner. And extensionless imports (CabInterior → './TrainConsist'),
// which node's resolver refuses: a resolve hook retries them with `.ts`.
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
const { CabInterior, CAB_ROOM, CAB_FRAMING, CAB_INSTRUMENT_EXTENT } = await import('../src/game/CabInterior.ts')
const { solveFraming } = await import('../src/game/framing.ts')
const { CAB_SIDE_WINDOW, FLOOR_Y, HALF_W, ROOF_Y, WALL_T, WINDSCREEN } = await import('../src/game/TrainConsist.ts')

/**
 * The release candidate's cab (acc8b64), digested with this very function
 * under the recording document. A change to any cab geometry or bake that
 * is NOT behind a fuse moves it.
 */
const RC_CAB_DIGEST = 'b3c73830e607c0a663838e9b'

const LEGACY = { cabBake: 'legacy', cabCeil: false, cabSky: false } as const
const ON = { cabBake: 'on', cabCeil: true, cabSky: true } as const

test('el pupitre, el rótulo y los guantes se precalientan con claves de programa propias', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...ON, cabDriver: true, cabFinish: true, cabCraft: true })
  const driver = new CabDriver(-2, true, true)
  const units = collectWarmUnits([cab.group, driver.group], {
    localClipping: true,
    onUnkeyedPatch: m => assert.fail(`Falta la clave de programa en ${m.type}`),
  })
  const keys = new Set<string>()
  for (const { object } of units) {
    const material = (object as THREE.Mesh).material
    for (const m of Array.isArray(material) ? material : [material]) {
      if (Object.hasOwn(m, 'onBeforeCompile')) keys.add(m.customProgramCacheKey())
    }
  }
  assert.equal(keys.size, 3)
})

test('el conductor exterior sigue ambos pupitres y los dedos de la cabina con un único dibujo', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...ON, cabDriver: true, cabFinish: true, cabCraft: true })
  const hands = new CabDriver(-2, true, true)
  const seat = new SeatedDriver(-2)
  const outside = new ExteriorDriver(seat, hands, cab)
  const { mesh } = outside
  assert.equal(mesh.visible, false)
  assert.equal(mesh.material.map, null)
  assert.equal(mesh.geometry.groups.length, 0)
  assert.ok(mesh.geometry.index!.count / 3 <= 5600)
  assert.ok(!mesh.castShadow && mesh.material.depthTest && !mesh.material.transparent)
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute
  const color = mesh.geometry.attributes.color as THREE.BufferAttribute
  const read = new THREE.Vector3()
  const point = new THREE.Vector3()
  const car = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(.04, 1.1, -.02)).setPosition(-715, 58, 206)
  const input = {
    speedKmh: 0, notch: 0, doorsOpenAmount: 0, distanceToStation: 310, targetStationIndex: 1, enabled: true,
  }
  const step = (dt: number, portrait: boolean, side: 'left' | 'right' = 'left') => {
    cab.setPortraitDesk(portrait)
    cab.update(dt, { ...input, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 })
    seat.update(cab.handleLight, .009, .01, .008)
    hands.update(dt, input, cab.masterGrip, cab.brakeGrip, cab.handleLight, portrait,
      cab.doorControl, 'exterior', cab.emergencyControl)
    outside.update(car, side, input.enabled, 0)
    assert.ok(mesh.visible && !seat.head.visible)
    // The gloves and their ten cuff vertices still follow the controls
    // exactly. Check the actual rendered sleeves, not just the poses.
    let k = seat.seatStart + seat.jacket.geometry.attributes.position.count + seat.portrait.geometry.attributes.position.count
    const stride = hands.arms!.mesh.geometry.attributes.position.count / 2
    for (const hand of [hands.left, hands.right]) {
      const centre = (row: number) => {
        const v = new THREE.Vector3()
        for (let i = 0; i < 10; i++) v.addScaledVector(read.fromBufferAttribute(pos, k + row * 10 + i), .1)
        return v
      }
      const wrist = centre(0), elbow = centre(6), shoulder = centre(12)
      const length = wrist.distanceTo(elbow) + elbow.distanceTo(shoulder)
      assert.ok(length < 1.20 && length > .75, 'sin brazos estirados o plegados sobre sí mismos')
      assert.ok(shoulder.z < -.39 && shoulder.z > -.57, 'el hombro acompaña al torso sobre el pupitre')
      assert.ok(Math.abs(shoulder.x) > .34 && Math.abs(shoulder.x) < .40)
      for (let i = 0; i < 10; i++) {
        point.fromBufferAttribute(hand.geometry.attributes.position, i).applyMatrix4(hand.matrix)
        assert.ok(read.fromBufferAttribute(pos, k + i).distanceTo(point) < 1e-6)
      }
      k += stride
    }
    for (const part of [hands.left, hands.right]) {
      const source = part.geometry.attributes.position
      for (let i = 0; i < source.count; i++, k++) {
        point.fromBufferAttribute(source, i).applyMatrix4(part.matrix)
        assert.ok(read.fromBufferAttribute(pos, k).distanceTo(point) < 1e-6)
      }
    }
  }
  for (const portrait of [false, true]) {
    for (const button of ['open', 'close', 'emergency'] as const) {
      input.notch = button === 'emergency' ? -8 : 0
      input.doorsOpenAmount = button === 'open' ? 1 : 0
      if (button === 'emergency') hands.gestures.pressEmergency()
      else hands.gestures.pressDoor(button)
      for (const dt of [.13, .16, .08, .08, .01, .12, .21, .5]) step(dt, portrait)
    }
    step(0, portrait)
    const version = [pos.version, color.version]
    step(0, portrait)
    assert.deepEqual([pos.version, color.version], version, 'pausar congela la postura sin transferir más datos')
    input.enabled = false
    hands.gestures.pressEmergency()
    step(.38, portrait)
    const stationary = pos.array.slice()
    step(0, portrait, 'right')
    assert.deepEqual(pos.array, stationary)
    input.enabled = true
    // Without advancing time, switching back must restore the original
    // first-person posture. No third-person sleeve may leak into the cab.
    hands.update(0, input, cab.masterGrip, cab.brakeGrip, cab.handleLight, portrait,
      cab.doorControl, seat.torso, cab.emergencyControl)
    const sleeves = hands.arms!.mesh.geometry.attributes.position
    let z = 0
    for (let i = 120; i < 130; i++) z += sleeves.getZ(i) / 10
    assert.ok(Math.abs(z - .04) < .02)
  }
  const eye = new THREE.Vector3(0, CAB_FIT.eyeHeight, CAB_OFFSET - CAR_OFFSETS[0]).applyMatrix4(car)
  assert.ok(read.setFromMatrixPosition(mesh.matrix).distanceTo(eye) < 1e-6)
  assert.ok(point.set(0, 0, -1).transformDirection(mesh.matrix).distanceTo(read.set(0, 0, 1).transformDirection(car)) < 1e-6)
  mesh.geometry.dispose()
  mesh.material.dispose()
  hands.dispose()
  seat.dispose()
  cab.dispose()
})

/**
 * Every attribute's bytes, every index, in scene order. One normalisation:
 * all NaNs are written as the one canonical NaN. The portable sin/cos of the
 * recording document leave 90 NaN vertices in each handle's knob (the real
 * trig leaves none), and a NaN's payload bits depend on the JIT tier that
 * produced it — the same build digested twice in one process came out
 * different until this.
 */
function digest(group: THREE.Object3D) {
  const h = createHash('sha256')
  group.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const g = m.geometry
    for (const name of Object.keys(g.attributes).sort()) {
      const arr = (g.getAttribute(name) as THREE.BufferAttribute).array as Float32Array
      const bytes = new Uint8Array(arr.byteLength)
      const view = new DataView(bytes.buffer)
      for (let i = 0; i < arr.length; i++) {
        if (Number.isNaN(arr[i])) view.setUint32(i * 4, 0x7fc00000, true)
        else view.setFloat32(i * 4, arr[i], true)
      }
      h.update(name)
      h.update(bytes)
    }
    if (g.index) h.update(new Uint8Array(g.index.array.buffer, g.index.array.byteOffset, g.index.array.byteLength))
  })
  return h.digest('hex').slice(0, 24)
}

/** The four vertex-coloured room meshes, in build order, with the tint each is baked from. */
function roomMeshes(cab: InstanceType<typeof CabInterior>) {
  const out: THREE.Mesh[] = []
  cab.group.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && (m.material as THREE.MeshBasicMaterial).vertexColors && m.parent === cab.group) out.push(m)
  })
  const tints = [0xdfe6df, 0xffffff, 0x9aa0a8, 0x303531]
  assert.equal(out.length, tints.length, 'shell, desk, fittings, accents')
  return out.map((mesh, i) => ({ mesh, tint: new THREE.Color(tints[i]), name: ['shell', 'desk', 'fittings', 'accents'][i] }))
}

const legacyCab = new CabInterior(new THREE.Scene(), LEGACY)
const onCab = new CabInterior(new THREE.Scene(), ON)
/** The bake alone: what the first commit's gates are about, with the roof fabrication left out. */
const bakeCab = new CabInterior(new THREE.Scene(), { ...ON, cabCeil: false })

test('legacy: the release candidate cab, byte for byte (geometry, normals, uvs, colours, indices)', () => {
  assert.equal(digest(legacyCab.group), RC_CAB_DIGEST)
  // The sky fuse does not touch geometry.
  assert.equal(digest(new CabInterior(new THREE.Scene(), { ...LEGACY, cabSky: true }).group), RC_CAB_DIGEST)
})

test('contract cab0212: holds with the fuses on and off, through the real enforce', () => {
  for (const cab of [legacyCab, onCab]) {
    assert.equal(enforceCab0212Budget(cab.report, true), true)
    assert.equal(cab.report.draws, CAB0212_BUDGET.draws)
    assert.equal(cab.report.textures, CAB0212_BUDGET.textures)
    assert.equal(cab.report.lights, 0)
    assert.equal(cab.report.unlit, true)
  }
  assert.equal(legacyCab.report.triangles, 2992)
  // 2 992 + ≤ 250 (bake) + ≤ 220 (cabceil): the meeting's hard cap. The
  // contract's 3 500 is never the number to aim at.
  assert.ok(onCab.report.triangles <= 3462, `${onCab.report.triangles} > 3462`)
})

/** The header box (BAKE_KIND.open): the one part allowed CAB_BAKE's open band. */
const onHeader = (x: number, y: number, z: number) =>
  y >= CAB_ROOM.windscreen.top - 1e-4 && Math.abs(z - CAB_ROOM.screenZ) <= 0.056 && Math.abs(x) <= CAB_ROOM.halfW + 1e-4

/** Every vertex of a baked mesh with its factor against the legacy value. */
function factorsOf(mesh: THREE.Mesh, tint: THREE.Color) {
  const g = mesh.geometry
  const pos = g.getAttribute('position').array as Float32Array
  const nor = g.getAttribute('normal').array as Float32Array
  const col = g.getAttribute('color').array as Float32Array
  const tl = luma709(tint.r, tint.g, tint.b)
  const out: { x: number; y: number; z: number; nx: number; ny: number; nz: number; f: number }[] = []
  for (let i = 0; i < pos.length / 3; i++) {
    const shade = shadeLegacy(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2])
    out.push({ x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2], nx: nor[i * 3], ny: nor[i * 3 + 1], nz: nor[i * 3 + 2], f: luma709(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]) / (tl * shade) })
  }
  return out
}

test('bake: the signed energy match (area-weighted mean ±2 % per mesh), the band, and hue untouched', () => {
  for (const { mesh, tint, name } of roomMeshes(bakeCab)) {
    const g = mesh.geometry
    const pos = g.getAttribute('position').array as Float32Array
    const nor = g.getAttribute('normal').array as Float32Array
    const col = g.getAttribute('color').array as Float32Array
    const index = g.index ? g.index.array : null
    const view = vertexViewWeights(pos, nor, index)
    const area = vertexAreas(pos, index)
    const tl = luma709(tint.r, tint.g, tint.b)
    let lv = 0
    let bv = 0
    let la = 0
    let ba = 0
    for (let i = 0; i < pos.length / 3; i++) {
      const shade = shadeLegacy(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2])
      const baked = luma709(col[i * 3], col[i * 3 + 1], col[i * 3 + 2])
      const legacy = tl * shade
      const f = baked / legacy
      const [lo, hi] = name === 'shell' && onHeader(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) ? [CAB_BAKE.openMin, CAB_BAKE.openMax] : [CAB_BAKE.minFactor, CAB_BAKE.maxFactor]
      assert.ok(f >= lo - 1e-4 && f <= hi + 1e-4, `${name}: factor ${f} outside [${lo}, ${hi}] at ${pos[i * 3]}, ${pos[i * 3 + 1]}, ${pos[i * 3 + 2]}`)
      // One scalar per vertex: the colour is the legacy colour scaled, so its hue cannot move.
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(col[i * 3 + c] - [tint.r, tint.g, tint.b][c] * shade * f) < 1e-5, `${name}: channel ${c} is not the legacy colour scaled`)
      lv += view[i] * legacy
      bv += view[i] * baked
      la += area[i] * legacy
      ba += area[i] * baked
    }
    // The gate as the meeting signed it (Marco 2): mean luma weighted by AREA.
    const byArea = ba / la
    assert.ok(Math.abs(byArea - 1) <= CAB_BAKE.energyTolerance, `${name}: area-weighted mean ${byArea.toFixed(4)} × legacy`)
    // And the picture the driver sees with it — the proxy for the ±3 % screen
    // gate, which is measured on captures: faces outside the forward frame
    // keep their legacy value, so matching on area does not move the light
    // the frame contains.
    const onScreen = bv / lv
    assert.ok(Math.abs(onScreen - 1) <= 0.03, `${name}: forward-picture mean ${onScreen.toFixed(4)} × legacy`)
  }
})

test('bake: no surface the driver can turn to goes below 0.75 × legacy; the walls beside and behind him are legacy', () => {
  // Every face turned to the eye (the rig's origin, which only rotates) and
  // not behind the desk — a superset of what LOOK_YAW_LIMIT / LOOK_PITCH_LIMIT
  // and the lens can show. Only the header may leave the band.
  const [shell] = roomMeshes(bakeCab)
  for (const { mesh, tint, name } of roomMeshes(bakeCab)) {
    for (const v of factorsOf(mesh, tint)) {
      const facing = -(v.nx * v.x + v.ny * v.y + v.nz * v.z) > 1e-6
      if (!facing || (name === 'shell' && onHeader(v.x, v.y, v.z))) continue
      assert.ok(v.f >= CAB_BAKE.minFactor - 1e-4, `${name}: ${v.f.toFixed(3)} × legacy at ${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}`)
    }
  }
  // The side walls behind the 運転士側窓 and the rear bulkhead: never in the
  // forward frame, so exactly as the release candidate had them.
  let behind = 0
  for (const v of factorsOf(shell.mesh, shell.tint)) {
    const wall = Math.abs(v.nx) > 0.999 && v.z > 0.05
    const bulkhead = v.nz < -0.999 && v.z > 0.5
    if (!wall && !bulkhead) continue
    behind++
    assert.ok(Math.abs(v.f - 1) < 1e-4, `behind the eye at ${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)}: ${v.f.toFixed(3)} × legacy`)
  }
  assert.ok(behind >= 8, 'found the walls behind the eye')
})

test("bake: the header carries Aiko's gradient, the jambs lighten by the glass, the gasket keeps its dark step", () => {
  const [shell, , , accents] = roomMeshes(bakeCab)
  const face = factorsOf(shell.mesh, shell.tint).filter((v) => v.nz > 0.999 && onHeader(v.x, v.y, v.z))
  const lip = Math.max(...face.filter((v) => Math.abs(v.y - CAB_ROOM.windscreen.top) < 1e-3).map((v) => v.f))
  const top = Math.max(...face.filter((v) => Math.abs(v.y - CAB_ROOM.ceil) < 1e-3).map((v) => v.f))
  // The header is matched on its own: its face's area-weighted mean is legacy.
  {
    const g = shell.mesh.geometry
    const area = vertexAreas(g.getAttribute('position').array as Float32Array, g.index ? g.index.array : null)
    const all = factorsOf(shell.mesh, shell.tint)
    let a = 0
    let fa = 0
    all.forEach((v, i) => {
      if (v.nz > 0.999 && onHeader(v.x, v.y, v.z) && v.y > CAB_ROOM.windscreen.top - 1e-4 && Math.abs(v.z - (CAB_ROOM.screenZ + 0.055)) < 1e-3 && Math.abs(v.x) > CAB_ROOM.windscreen.halfW + 0.1) {
        a += area[i]
        fa += area[i] * v.f
      }
    })
    assert.ok(a > 0 && Math.abs(fa / a - 1) <= CAB_BAKE.energyTolerance, `header face mean ${(fa / a).toFixed(4)} × legacy`)
  }
  // Aiko (1): ≥ 1.6× lip/roof on screen — 1.6^2.2 in linear light.
  assert.ok(lip / top >= 1.6 ** 2.2, `header lip/top ${(lip / top).toFixed(2)} (linear)`)
  // The jambs: their glass edge lighter than legacy, their wall edge not lighter than the glass edge.
  const jamb = factorsOf(shell.mesh, shell.tint).filter((v) => v.nz > 0.999 && v.y < CAB_ROOM.windscreen.top - 1e-3 && v.y > CAB_ROOM.windscreen.bottom - 1e-3)
  const glassEdge = jamb.filter((v) => Math.abs(Math.abs(v.x) - CAB_ROOM.windscreen.halfW) < 1e-3)
  const wallEdge = jamb.filter((v) => Math.abs(Math.abs(v.x) - CAB_ROOM.halfW) < 1e-3)
  assert.ok(glassEdge.length >= 2 && wallEdge.length >= 2, 'found the jambs')
  for (const v of glassEdge) assert.ok(v.f > 1.05, `jamb by the glass at ${v.f.toFixed(3)} × legacy`)
  assert.ok(Math.min(...glassEdge.map((v) => v.f)) > Math.max(...wallEdge.map((v) => v.f)), 'jambs lighten toward the glass')
  // The gasket's head (0.045 tall, centred 12 mm over the glass), under the
  // lit lip, held at legacy: the dark step stays.
  const head = factorsOf(accents.mesh, accents.tint).filter((v) => Math.abs(Math.abs(v.y - (CAB_ROOM.windscreen.top + 0.012)) - 0.0225) < 1e-4 && v.z < CAB_ROOM.screenZ + 0.1)
  assert.ok(head.length >= 8, 'found the gasket head')
  for (const v of head) assert.ok(Math.abs(v.f - 1) < 1e-4, `gasket head at ${v.f.toFixed(3)} × legacy`)
})

test('bake: the 防眩 desk top never above 1.15 × legacy, the binnacle held at legacy, the desk front in penumbra', () => {
  const desk = roomMeshes(bakeCab)[1].mesh.geometry
  const pos = desk.getAttribute('position')
  const nor = desk.getAttribute('normal')
  const col = desk.getAttribute('color')
  const deskTop = CAB_ROOM.desk.top + 0.045
  const binnacle = new THREE.Vector3(0, Math.sin(0.38), Math.cos(0.38))
  let tops = 0
  let faces = 0
  let front = 0
  for (let i = 0; i < pos.count; i++) {
    const f = col.getY(i) / shadeLegacy(nor.getX(i), nor.getY(i), nor.getZ(i))
    if (nor.getY(i) > 0.999 && Math.abs(pos.getY(i) - deskTop) < 1e-3) {
      tops++
      assert.ok(f <= CAB_BAKE.antiGlareMax + 1e-4, `desk top at ${f.toFixed(3)} × legacy`)
    }
    // The fascia: the desk's front face, toward the driver, under the top.
    if (nor.getZ(i) > 0.999 && pos.getY(i) < CAB_ROOM.desk.top - 0.04 && Math.abs(pos.getZ(i) - CAB_ROOM.desk.nearZ - 0.04) < 1e-3 && Math.abs(pos.getX(i)) <= CAB_ROOM.desk.halfW + 1e-3) {
      front++
      assert.ok(f < 1, `fascia at ${f.toFixed(3)} × legacy: not in penumbra`)
    }
    if (Math.abs(nor.getX(i)) < 1e-4 && Math.abs(nor.getY(i) - binnacle.y) < 1e-4 && Math.abs(nor.getZ(i) - binnacle.z) < 1e-4) {
      faces++
      assert.ok(Math.abs(f - 1) <= CAB_BAKE.keepTolerance, `binnacle face at ${f.toFixed(3)} × legacy`)
    }
  }
  assert.ok(tops >= 4, 'found the desk top')
  assert.ok(faces >= 4, 'found the binnacle face')
  assert.ok(front >= 4, 'found the fascia')
  // NOT asserted, and reported as open: Aiko's (1) desk gate (far edge ≥ 1.3×
  // its front on screen). The top is held at legacy so the dials' surround
  // keeps its contrast (Lena), and a held top has no gradient to show.
})

test('bake: kept faces and hidden faces stay at legacy; the band and the cap are what the normalisation enforces', () => {
  // Synthetic: one quad seen from the eye, one held, one hidden.
  const positions = new Float32Array([-1, 0.5, -2, 1, 0.5, -2, -1, -0.5, -2, 1, -0.5, -2])
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
  const index = [0, 2, 1, 1, 2, 3]
  const res = bakeCabLight({ positions, normals, index, raw: [10, 10, 0.01, 0.01], kind: [0, 0, 0, 0] }, [1, 1, 1])
  for (const f of res.factors) assert.ok(f >= CAB_BAKE.minFactor - 1e-6 && f <= CAB_BAKE.maxFactor + 1e-6)
  assert.ok(res.factors[0] > res.factors[2], 'the lit edge is the light one')
  const held = bakeCabLight({ positions, normals, index, raw: [10, 10, 0.01, 0.01], kind: [BAKE_KIND.keep, 1, 1, 1] }, [1, 1, 1])
  assert.deepEqual([...held.factors], [1, 1, 1, 1])
  const hidden = bakeCabLight({ positions, normals, index, raw: [HIDDEN_FACE, HIDDEN_FACE, HIDDEN_FACE, HIDDEN_FACE] }, [1, 1, 1])
  assert.deepEqual([...hidden.factors], [1, 1, 1, 1])
  const glare = bakeCabLight({ positions, normals, index, raw: [10, 10, 0.01, 0.01], kind: [2, 2, 2, 2] }, [1, 1, 1])
  for (const f of glare.factors) assert.ok(f <= CAB_BAKE.antiGlareMax + 1e-6)
})

test('room: the shared constants and nothing else, the two side windows mirrored (Haruto c)', () => {
  const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} != ${b}`)
  close(CAB_ROOM.windscreen.halfW, WINDSCREEN.outer, 'windscreen half width')
  close(CAB_ROOM.windscreen.top - CAB_ROOM.windscreen.bottom, WINDSCREEN.paneH, 'windscreen height')
  close(CAB_ROOM.windscreen.bottom - CAB_ROOM.floor, WINDSCREEN.bottom - FLOOR_Y, 'sill height')
  close(CAB_ROOM.ceil - CAB_ROOM.floor, ROOF_Y - FLOOR_Y, 'floor to roof')
  close(CAB_ROOM.halfW, HALF_W - WALL_T, 'inner half width')
  close(CAB_ROOM.side.x, HALF_W - WALL_T, 'side windows in the wall')
  close(CAB_ROOM.side.top - CAB_ROOM.side.bottom, CAB_SIDE_WINDOW.y1 - CAB_SIDE_WINDOW.y0, 'side window height')
  close(CAB_ROOM.side.back - CAB_ROOM.side.front, CAB_SIDE_WINDOW.z1 - CAB_SIDE_WINDOW.z0, 'side window length')
  close(CAB_ROOM.side.bottom - CAB_ROOM.floor, CAB_SIDE_WINDOW.y0 - FLOOR_Y, 'side window sill')
  close(CAB_ROOM.windscreen.z, CAB_ROOM.screenZ, 'glass plane')
  const [glass, left, right] = cabApertures(CAB_ROOM)
  assert.equal(glass.samplesU * glass.samplesV, 12)
  assert.equal(left.samplesU * left.samplesV, 4)
  for (const k of [1, 2] as const) close(left.origin[k], right.origin[k], `mirrored origin ${k}`)
  close(left.origin[0], -right.origin[0], 'mirrored x')
  close(left.inward[0], -right.inward[0], 'mirrored normal')
})

test('the bake is told nothing about the hour, the night or the tunnel (Diego)', () => {
  assert.equal(bakeCabLight.length, 2)
  const code = readFileSync(new URL('../src/game/cabBake.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
  for (const word of ['night', 'tunnel', 'hour', 'timeOfDay', 'Math.random', 'document', 'three']) {
    assert.ok(!code.includes(word), `cabBake.ts code mentions ${word}`)
  }
})

// ————————————————————————————————————————————————————————————————
// D3-1, second commit — cabceil: the roof's fabrication.
// ————————————————————————————————————————————————————————————————

/** Haruto's list, and only it: what cabceil may build. */
const HARUTO_LIST = new Set(['joint', 'screw', 'lamp housing', 'lamp diffuser', 'outlet frame', 'outlet slat', 'access cover'])

test('cabceil: Haruto\'s pieces and nothing else — one lamp housing (off), one cover, ≤ 5 slats', () => {
  const pieces = onCab.ceilPieces
  for (const p of pieces) assert.ok(HARUTO_LIST.has(p), `${p} is not on the signed list`)
  const count = (name: string) => pieces.filter((p) => p === name).length
  assert.equal(count('lamp housing'), 1)
  assert.equal(count('lamp diffuser'), 1)
  assert.equal(count('access cover'), 1)
  assert.ok(count('outlet slat') >= 1 && count('outlet slat') <= 5, `${count('outlet slat')} slats`)
  assert.ok(count('joint') >= 3, 'panel joints')
  assert.ok(count('screw') >= 4, 'screws')
  assert.deepEqual(bakeCab.ceilPieces, [], 'cabceil=legacy builds none')
  assert.deepEqual(legacyCab.ceilPieces, [])
})

test('cabceil: inside the meeting\'s cap, one fused draw, and not a single other vertex moved', () => {
  const extra = onCab.report.triangles - bakeCab.report.triangles
  assert.ok(extra > 0 && extra <= 220, `cabceil adds ${extra} triangles (cap +220)`)
  assert.ok(onCab.report.triangles <= 3462)
  assert.equal(onCab.report.draws, bakeCab.report.draws)
  assert.equal(onCab.report.textures, bakeCab.report.textures)
  // The pieces are appended to the lining (shell) mesh as `follow`: the
  // lining's own vertices keep every byte of position, normal and colour.
  const before = roomMeshes(bakeCab)[0].mesh.geometry
  const after = roomMeshes(onCab)[0].mesh.geometry
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = before.getAttribute(name).array as Float32Array
    const b = after.getAttribute(name).array as Float32Array
    assert.ok(b.length > a.length)
    assert.deepEqual(Buffer.from(b.buffer, b.byteOffset, a.byteLength), Buffer.from(a.buffer, a.byteOffset, a.byteLength), `lining ${name} moved`)
  }
  // And every other mesh is the bake-only cab exactly.
  const others = (cab: InstanceType<typeof CabInterior>) => roomMeshes(cab).slice(1).map((m) => m.mesh)
  const g = new THREE.Group()
  const h = new THREE.Group()
  for (const m of others(bakeCab)) g.add(m.clone())
  for (const m of others(onCab)) h.add(m.clone())
  assert.equal(digest(h), digest(g))
})

test('cabceil: also builds over the legacy bake, within the cap', () => {
  const cab = new CabInterior(new THREE.Scene(), { cabBake: 'legacy', cabCeil: true, cabSky: false })
  assert.equal(enforceCab0212Budget(cab.report, true), true)
  assert.ok(cab.report.triangles - legacyCab.report.triangles <= 220)
})

test('a part that is not indexed (the RoundedBoxGeometry trap) bakes as the merge lays it out, on and legacy', () => {
  for (const cab of [bakeCab, legacyCab]) {
    const parts = [new THREE.BoxGeometry(0.4, 0.4, 0.4).translate(0, 0.9, -1.8), new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0.5, 0.9, -1.8).toNonIndexed()]
    parts[1].userData.albedo = 0.5
    const geo = (cab as unknown as { bakeMerged(n: string, p: THREE.BufferGeometry[], t: THREE.Color): THREE.BufferGeometry }).bakeMerged('probe', parts, new THREE.Color(0xffffff))
    const color = geo.getAttribute('color')
    assert.equal(geo.index, null)
    assert.equal(color.count, 36 + 36)
    // The albedo landed on the second part's 36 vertices and only there.
    const shade = (i: number) => shadeLegacy(geo.getAttribute('normal').getX(i), geo.getAttribute('normal').getY(i), geo.getAttribute('normal').getZ(i))
    if (cab === legacyCab) {
      for (let i = 0; i < 36; i++) assert.ok(Math.abs(color.getY(i) - shade(i)) < 1e-6)
      for (let i = 36; i < 72; i++) assert.ok(Math.abs(color.getY(i) - 0.5 * shade(i)) < 1e-6)
    }
  }
})

test('pupitre: los dos mandos se mantienen bajo los testigos y el destino en todo el recorrido', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...ON, cabFinish: true })
  const { annunciators, next } = CAB_INSTRUMENT_EXTENT
  const bottom = Math.min(annunciators.y0, next.y0)
  const controls = cab as unknown as { mascon: THREE.Object3D; brakeHandle: THREE.Object3D }
  for (const pivot of [controls.mascon, controls.brakeHandle]) {
    const mesh = pivot.children[0] as THREE.Mesh
    const points = mesh.geometry.getAttribute('position')
    // Continuous bound, not a few notches. At ANY angle around Y the
    // vertex's depth is at most the pivot's plus its horizontal radius.
    // The highest projected point is at maximum depth (negative y).
    // If even that ray passes below the screen then so does the triangle.
    let top = -Infinity
    for (let i = 0; i < points.count; i++) {
      const y = pivot.position.y + points.getY(i)
      const depth = -pivot.position.z + Math.hypot(points.getX(i), points.getZ(i))
      assert.ok(y < 0 && depth > 0)
      top = Math.max(top, y / depth)
    }
    assert.ok(Number.isFinite(top) && top < bottom - 0.01, `${top} frente a ${bottom}`)
  }
  cab.dispose()
})

test('pupitre: una sola hoja sustituye al panel antiguo sin añadir mallas, luces ni texturas', () => {
  for (const flags of [LEGACY, ON, { ...LEGACY, cabCeil: true }]) {
    const cab = new CabInterior(new THREE.Scene(), { ...flags, cabFinish: true })
    const before = new CabInterior(new THREE.Scene(), { ...flags, cabFinish: false })
    assert.equal(enforceCab0212Budget(cab.report, true), true)
    assert.equal(cab.report.draws, before.report.draws)
    assert.equal(cab.report.textures, before.report.textures)
    assert.ok(cab.report.triangles < before.report.triangles)
    const panel = roomMeshes(cab)[1].mesh
    const tex = (panel.material as THREE.MeshBasicMaterial).map!
    const canvas = tex.image as HTMLCanvasElement
    assert.deepEqual([canvas.width, canvas.height], [1024, 192])
    const uv = panel.geometry.getAttribute('uv')
    let faceVertices = 0
    for (let i = 0; i < uv.count; i++) if (uv.getY(i) >= 0.25) faceVertices++
    assert.equal(faceVertices, 4)
    cab.dispose()
    before.dispose()
  }
})

test('JL 301: el recuerdo queda en el montante y el acabado reutiliza el presupuesto de 0.3.0', () => {
  for (const flags of [LEGACY, ON, { ...LEGACY, cabCeil: true }]) {
    const desk = { ...flags, cabFinish: true, cabDriver: true, cabPatina: true }
    const before = new CabInterior(new THREE.Scene(), { ...desk, cabCraft: false })
    const cab = new CabInterior(new THREE.Scene(), { ...desk, cabCraft: true })
    assert.ok(enforceCab0212Budget(cab.report, true))
    assert.equal(cab.report.draws, before.report.draws)
    assert.equal(cab.report.textures, before.report.textures)
    assert.ok(cab.report.triangles < before.report.triangles)
    assert.equal(cab.report.lights, 0)
    let keepsake = 0
    cab.group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh) || !obj.material.map) return
      const { width, height } = obj.material.map.image
      if (width !== 384 || height !== 512) return
      const uv = obj.geometry.getAttribute('uv')
      const pos = obj.geometry.getAttribute('position')
      for (let i = 0; i < uv.count; i++) {
        if (uv.getX(i) < .79) continue
        keepsake++
        assert.ok(pos.getX(i) < -WINDSCREEN.outer)
        assert.ok(pos.getX(i) > -CAB_ROOM.halfW)
        assert.ok(pos.getZ(i) > CAB_ROOM.screenZ + .096)
      }
    })
    assert.equal(keepsake, 6)
    before.dispose()
    cab.dispose()
  }
})

test('JL 301: tablero continuo, esmalte sin estirar y herrajes sin restos del atlas', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...LEGACY, cabFinish: true, cabCraft: true, cabPatina: true, cabDriver: true })
  const [, { mesh: desk }, { mesh: fittings }] = roomMeshes(cab)
  const top = CAB_ROOM.desk.top
  const probe = (x: number, ahead: number, target = desk) =>
    new THREE.Raycaster(new THREE.Vector3(x, top + .28, -ahead), new THREE.Vector3(0, -1, 0)).intersectObject(target, false)
  // Former clip, switch bank, right tray and peg. All four must be flush.
  for (const [x, ahead] of [[-1.20, 1.50], [-1.24, 1.16], [1.22, 1.20], [.90, 1.22]]) {
    assert.ok(Math.abs(probe(x, ahead)[0].point.y - (top + .045)) < 1e-5)
  }
  const { width, height } = (desk.material as THREE.MeshBasicMaterial).map!.image as HTMLCanvasElement
  const uv = probe(0, 1.40)[0].uv!
  const across = Math.abs(probe(.20, 1.40)[0].uv!.x - uv.x) * width
  const along = Math.abs(probe(0, 1.60)[0].uv!.y - uv.y) * height
  assert.ok(across > 1 && Math.abs(across / along - 1) < .02, 'misma escala en los dos ejes')
  const caps = fittings.geometry.getAttribute('uv')
  for (let i = 0; i < caps.count; i++) {
    assert.equal(caps.getX(i), caps.getX(0))
    assert.equal(caps.getY(i), caps.getY(0))
  }
  // The marks should sit on the control, not hang free of it.
  for (const [x, count, start, sweep] of [[-.62, 6, .20, .85], [.62, 9, -.18, -.95]]) {
    for (let j = 0; j < count; j++) {
      const a = start + sweep * j / (count - 1)
      const hits = probe(x - .085 * Math.sin(a), 1.36 + .085 * Math.cos(a), fittings)
      assert.ok(hits.some(h => Math.abs(h.point.y - top - .104) < 1e-5))
      assert.ok(hits.some(h => Math.abs(h.point.y - top - .103) < 1e-5))
    }
  }
  cab.dispose()
})

test('el tablero vertical recibe los huecos de alfa de las lámparas sobre fondo transparente', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...LEGACY, cabFinish: true, cabCraft: true })
  const desk = roomMeshes(cab)[1].mesh
  const atlas = (desk.material as THREE.MeshBasicMaterial).map!.image as unknown as RecordingCanvas
  const copy = atlas.lines.findIndex(line => line.startsWith('drawImage(canvas(') && line.endsWith(',0,144,160,48,192,144,160,48)'))
  assert.ok(copy > 0)
  // An opaque destination would fill the punched-out lamp mask again.
  assert.equal(atlas.lines[copy - 1], 'clearRect(192,144,160,48)')
  cab.dispose()
})

test('JL 301: los voltímetros laterales mantienen la proporción del dibujo y quedan bajo el marcador', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...LEGACY, cabFinish: true, cabCraft: true, cabPatina: true })
  let panels = 0
  cab.group.traverse(obj => {
    if (!(obj instanceof THREE.Mesh) || !obj.material.map) return
    const { width, height } = obj.material.map.image
    if (width !== 256 || height !== 512) return
    const pos = obj.geometry.getAttribute('position')
    for (const side of [-1, 1]) {
      const bounds = new THREE.Box3()
      for (let i = 0; i < pos.count; i++) {
        if (pos.getX(i) * side > 0) bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i))
      }
      const size = bounds.getSize(new THREE.Vector3())
      assert.ok(Math.abs(size.z / size.y - width / height) < 1e-5)
      assert.ok(bounds.max.y < .34)
      panels++
    }
  })
  assert.equal(panels, 2)
  cab.dispose()
})

test('girar el teléfono conserva los pivotes, el freno y el atlas sin acumular geometrías', () => {
  for (const flags of [LEGACY, ON]) {
    const cab = new CabInterior(new THREE.Scene(), { ...flags, cabFinish: true, cabCraft: true, cabDriver: true })
    const { pivot } = cab.brakeGrip
    const uv = roomMeshes(cab)[1].mesh.geometry.getAttribute('uv')
    const original = uv.array.slice()
    const collect = () => {
      const meshes: THREE.BufferGeometry[] = []
      cab.group.traverse(o => { if (o instanceof THREE.Mesh) meshes.push(o.geometry) })
      return meshes
    }
    const full = collect()
    const state = { speedKmh: 40, notch: -7, doorsOpenAmount: 0, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 }
    cab.update(.2, state)
    const braking = pivot.rotation.y
    cab.setPortraitDesk(true)
    const compact = collect()
    assert.equal(compact.filter((g, i) => g !== full[i]).length, 3)
    const shifted = uv.array.slice()
    assert.ok(shifted.some((v, i) => v !== original[i]))
    for (let i = 0; i < original.length; i++) {
      if (original[i] === shifted[i]) continue
      assert.equal(i % 2, 0)
      assert.equal(shifted[i] - original[i], 192 / 1024)
    }
    const angle = pivot.rotation.y
    for (let i = 0; i < 10; i++) {
      const narrow = i % 2 === 0
      cab.setPortraitDesk(narrow)
      assert.equal(cab.brakeGrip.pivot, pivot)
      assert.equal(pivot.rotation.y, narrow ? angle : braking)
      assert.deepEqual(uv.array, narrow ? shifted : original)
      collect().forEach((g, j) => assert.equal(g, (narrow ? compact : full)[j]))
    }
    cab.dispose()
  }
})

test('los guantes quedan dentro de la pantalla y fuera de la palanca táctil de P5 a emergencia', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...LEGACY, cabFinish: true, cabCraft: true, cabDriver: true })
  const driver = new CabDriver(-2, true, true)
  cab.setPortraitDesk(true)
  const p = new THREE.Vector3()
  for (const [width, height] of [[430, 932], [390, 844], [360, 856], [320, 568]]) {
    const lens = solveFraming({ width, height, cab: CAB_FRAMING, mode: 'cab', view: 'wide', portraitDesk: true,
      safe: { top: 0, right: 0, bottom: 0, left: 0 }, legacy: false, hud: [] })
    const cam = new THREE.PerspectiveCamera(lens.fovY, width / height, .01, 100)
    cam.rotation.x = -lens.pitchDown!
    cam.updateMatrixWorld()
    for (const notch of [5, 0, -7, -8]) {
      const input = { speedKmh: 35, notch, doorsOpenAmount: 0, distanceToStation: 150, targetStationIndex: 1, enabled: false }
      cab.update(1, { ...input, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 })
      driver.update(1, input, cab.masterGrip, cab.brakeGrip, cab.handleLight, true, cab.doorControl)
      driver.group.updateMatrixWorld(true)
      for (const hand of [driver.left, driver.right]) {
        const pos = hand.geometry.getAttribute('position')
        let minX = Infinity, maxX = -Infinity, maxY = -Infinity
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i)
          if (p.z > .214) continue // Ignore sleeve and cuff.
          p.applyMatrix4(hand.matrixWorld).project(cam)
          minX = Math.min(minX, (1 + p.x) * width / 2)
          maxX = Math.max(maxX, (1 + p.x) * width / 2)
          maxY = Math.max(maxY, (1 - p.y) * height / 2)
        }
        assert.ok(minX > 0 && maxX < width - 56 && maxX > minX && maxY < height - 60,
          `${width}×${height}, notch ${notch}: ${minX}..${maxX}, bottom ${maxY}`)
      }
    }
  }
  driver.dispose()
  cab.dispose()
})

test('pulsador de puertas: el índice sigue el recorrido físico de apertura y cierre, sin mallas nuevas', () => {
  const worst = new CabInterior(new THREE.Scene(), { ...ON, cabDriver: true, cabFinish: false })
  assert.ok(worst.report.triangles <= 3462, 'el pulsador cabe incluso con el pupitre antiguo y el horneado')
  worst.dispose()
  for (const flags of [LEGACY, ON]) {
    const desk = { ...flags, cabFinish: true, cabCraft: true }
    const cab = new CabInterior(new THREE.Scene(), { ...desk, cabDriver: true })
    const before = new CabInterior(new THREE.Scene(), { ...desk, cabDriver: false })
    const driver = new CabDriver(-2)
    if (flags === LEGACY) cab.setPortraitDesk(true)
    assert.equal(enforceCab0212Budget(cab.report, true), true)
    assert.equal(cab.report.draws, before.report.draws)
    assert.equal(cab.report.textures, before.report.textures)
    assert.ok(cab.report.triangles - before.report.triangles <= 160)
    let triangles = cab.report.triangles
    for (const glove of [driver.left, driver.right]) triangles += glove.geometry.index!.count / 3
    assert.ok(triangles <= CAB0212_BUDGET.triangles + 2400)
    const door = cab.doorControl
    const home = door.contact.clone()
    const accents = roomMeshes(cab)[3].mesh.geometry
    const positions = accents.getAttribute('position') as THREE.BufferAttribute
    const colors = accents.getAttribute('color') as THREE.BufferAttribute
    const rest = positions.array.slice()
    const enamel = colors.array.slice()
    const glove = driver.left.geometry.getAttribute('position')
    const parked = glove.array.slice()
    const tip = new THREE.Vector3()
    const input = {
      speedKmh: 0, notch: -1, doorsOpenAmount: 0.1, distanceToStation: 0, targetStationIndex: 1, enabled: true,
    }
    const update = (dt: number) => {
      driver.update(dt, input, cab.masterGrip, cab.brakeGrip, cab.handleLight, flags === LEGACY, door)
      driver.left.updateMatrix()
    }
    update(0.1)
    const right = driver.right.position.clone()
    for (const command of ['open', 'close'] as const) {
      driver.gestures.pressDoor(command)
      update(0.29)
      for (const dt of [0, 0.03, 0.07, 0.05, 0.06, 0.04]) {
        update(dt)
        let nearest = Infinity
        for (let i = 0; i < glove.count; i++) {
          tip.fromBufferAttribute(glove, i).applyMatrix4(driver.left.matrix)
          nearest = Math.min(nearest, tip.distanceTo(door.contact))
        }
        assert.ok(nearest < 0.001, `finger is ${nearest} away from the button`)
        assert.ok(driver.right.position.distanceTo(right) < 1e-8, 'el freno queda atendido')
        if (driver.gestures.doorDepth === 1) {
          assert.ok(Math.abs(home.distanceTo(door.contact) - 0.014) < 1e-7)
          const cap = colors.updateRanges[0].start / 3
          assert.equal(colors.getY(cap) > colors.getX(cap), command === 'open')
          assert.notDeepEqual(positions.array, rest)
          assert.equal(positions.updateRanges.length, 1)
          assert.ok(positions.updateRanges[0].count < positions.array.length / 4)
        }
      }
      update(0.4)
      assert.deepEqual(positions.array, rest)
      assert.deepEqual(colors.array, enamel)
      assert.deepEqual(glove.array, parked)
      const version = positions.version
      update(0.1)
      assert.equal(positions.version, version)
    }
    driver.dispose()
    cab.dispose()
    before.dispose()
  }
})

test('EB: el índice derecho acompaña el pulsador hasta el fondo y vuelve a la empuñadura', () => {
  for (const portrait of [false, true]) {
    const cab = new CabInterior(new THREE.Scene(), { ...ON, cabDriver: true, cabFinish: true, cabCraft: true })
    cab.setPortraitDesk(portrait)
    const driver = new CabDriver(-2, true, true)
    const input = {
      speedKmh: 42, notch: -8, doorsOpenAmount: 0, distanceToStation: 310, targetStationIndex: 1, enabled: true,
    }
    cab.update(1, { ...input, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 })
    const step = (dt: number) => driver.update(dt, input, cab.masterGrip, cab.brakeGrip, cab.handleLight,
      portrait, cab.doorControl, undefined, cab.emergencyControl)
    step(.1)
    const left = driver.left.position.clone(), right = driver.right.position.clone()
    const key = cab.emergencyControl.contact, home = key.clone(), door = cab.doorControl.contact.clone()
    const glove = driver.right.geometry.getAttribute('position')
    const desk = roomMeshes(cab)[3].mesh.geometry
    const positions = desk.getAttribute('position') as THREE.BufferAttribute
    const colors = desk.getAttribute('color') as THREE.BufferAttribute
    const rest = positions.array.slice(), enamel = colors.array.slice()
    driver.gestures.pressEmergency()
    const v = new THREE.Vector3()
    for (const dt of [.29, .035, .06, .12, .05, .055]) {
      step(dt)
      driver.right.updateMatrix()
      assert.ok(driver.left.position.equals(left))
      assert.ok(cab.doorControl.contact.equals(door))
      assert.ok(Math.abs(home.distanceTo(key) - .014 * driver.gestures.emergencyDepth) < 1e-7)
      let nearest = Infinity
      for (let i = 0; i < glove.count; i++) {
        v.fromBufferAttribute(glove, i).applyMatrix4(driver.right.matrix)
        nearest = Math.min(nearest, v.distanceTo(key))
      }
      assert.ok(nearest < .00001, `distancia al botón: ${nearest}`)
      if (driver.gestures.emergencyDepth === 1) {
        assert.notDeepEqual(positions.array, rest)
        assert.notDeepEqual(colors.array, enamel)
        assert.equal(positions.updateRanges.length, 1)
      }
    }
    step(.4)
    assert.ok(driver.right.position.distanceTo(right) < 1e-8)
    assert.deepEqual(positions.array, rest)
    assert.deepEqual(colors.array, enamel)
    const version = positions.version
    step(1)
    assert.equal(positions.version, version)
    driver.dispose()
    cab.dispose()
  }
})

test('las dos teclas físicas se pueden distinguir con la cámara real en ambas orientaciones', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...LEGACY, cabDriver: true, cabFinish: true, cabCraft: true })
  for (const [width, height] of [[932, 430], [640, 320], [390, 844], [320, 568]]) {
    cab.setPortraitDesk(width < height)
    const lens = solveFraming({ width, height, cab: CAB_FRAMING, mode: 'cab', view: 'wide', portraitDesk: true,
      safe: { top: 0, right: 0, bottom: 0, left: 0 }, legacy: false, hud: [] })
    const cam = new THREE.PerspectiveCamera(lens.fovY, width / height, .01, 100)
    cam.rotation.x = -(lens.pitchDown ?? 0)
    cam.setViewOffset(width, height, 0, lens.shiftY * height / 2, width, height)
    cam.updateMatrixWorld()
    const canvas = { width, height, left: 5, top: 11 } as DOMRect
    const tap = (contact: THREE.Vector3) => {
      const p = contact.clone().project(cam)
      return cab.buttonAt(cam, canvas, canvas.left + (1 + p.x) * width / 2, canvas.top + (1 - p.y) * height / 2)
    }
    cab.visible = true
    assert.equal(tap(cab.doorControl.contact), 'door')
    assert.equal(tap(cab.emergencyControl.contact), 'emergency')
    assert.equal(cab.buttonAt(cam, canvas, 0, 0), null)
    cab.visible = false
    assert.equal(tap(cab.emergencyControl.contact), null)
  }
  cab.dispose()
})

test('aprendiz: el índice sigue el bisel y señala por debajo de las placas sin cruzar la aguja', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...ON, cabDriver: true, cabFinish: true, cabCraft: true })
  const driver = new CabDriver(-2, true, true)
  const box = CAB_INSTRUMENT_EXTENT.speedometer
  const ray = new THREE.Raycaster()
  const tip = new THREE.Vector3()
  const glove = driver.left.geometry.getAttribute('position')
  // The actual needle ends at 56/128 of the face radius, 40% of the
  // distance from the pivot to the teaching mark on the outer bezel.
  const needle = [0, 20, 40, 60, 80, 100, 120].map(kmh => {
    const { centre, rim } = cab.speedReference(kmh)
    return centre.lerp(rim, .40)
  })
  for (const portrait of [false, true]) {
    cab.setPortraitDesk(portrait)
    for (const lesson of ['speed', 'left', 'right'] as const) {
      const state = { speedKmh: 32, notch: lesson === 'speed' ? 5 : -3, doorsOpenAmount: 0,
        distanceToStation: 325, targetStationIndex: 1, enabled: true, desk: true, lesson }
      cab.update(1, { ...state, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 })
      const step = (dt: number) => driver.update(dt, state, cab.masterGrip, cab.brakeGrip, cab.handleLight,
        portrait, cab.doorControl, undefined, cab.emergencyControl)
      driver.gestures.reset()
      step(0)
      const left = driver.left.position.clone(), right = driver.right.position.clone()
      for (let frame = 1; frame <= 41; frame++) {
        step(1 / 30)
        assert.ok(driver.right.position.equals(right))
        driver.group.updateMatrixWorld(true)
        for (const point of needle) {
          ray.far = point.length()
          ray.ray.direction.copy(point).normalize()
          assert.equal(ray.intersectObject(driver.group).length, 0)
        }
        if (frame !== 18) continue
        let front = 0
        for (let i = 1; i < glove.count; i++) if (glove.getZ(i) < glove.getZ(front)) front = i
        tip.fromBufferAttribute(glove, front).applyMatrix4(driver.left.matrixWorld)
        const x = tip.x / -tip.z, y = tip.y / -tip.z
        if (lesson === 'speed') {
          const dx = (x - box.x0) / (box.x1 - box.x0)
          const dy = (y - box.y0) / (box.y1 - box.y0)
          assert.ok(Math.abs(Math.hypot(dx - .5, dy - .5) - .5) < .05)
          assert.ok(portrait ? dy < .1 : dx < .1)
        } else {
          assert.ok(y > CAB_FRAMING.glassBottom && y < -.10)
          assert.ok(lesson === 'left' ? x < -.15 : x > -.04)
        }
      }
      assert.ok(driver.left.position.equals(left))
    }
  }
  driver.dispose()
  cab.dispose()
})

test('al mantener la señal de salida el guante deja leer la pantalla de destino en horizontal', () => {
  const cab = new CabInterior(new THREE.Scene())
  const driver = new CabDriver(-2)
  let destination: THREE.Mesh | undefined
  for (const child of cab.group.children) {
    if (child instanceof THREE.Mesh && child.geometry.type === 'PlaneGeometry' && child.geometry.parameters.width === 0.56) {
      destination = child
    }
  }
  assert.ok(destination)
  cab.group.add(driver.group)
  const state = {
    speedKmh: 0, notch: 5, doorsOpenAmount: 0, distanceToStation: 428, targetStationIndex: 1, enabled: true,
  }
  cab.update(0.55, { ...state, nightFactor: 0, tunnelFactor: 0, coldOutside: 0, frost: 0 })
  driver.update(0.55, state, cab.masterGrip, cab.brakeGrip, cab.handleLight, false, cab.doorControl)
  cab.group.updateMatrixWorld(true)
  assert.ok(driver.right.position.y > -0.3)
  const ray = new THREE.Raycaster()
  for (let x = -4; x <= 4; x++) for (let y = -2; y <= 2; y++) {
    const point = new THREE.Vector3(x * 0.06, y * 0.025, 0).applyMatrix4(destination.matrixWorld)
    ray.far = point.length()
    ray.ray.direction.copy(point).normalize()
    assert.equal(ray.intersectObject(driver.group).length, 0)
  }
  driver.dispose()
  cab.dispose()
})

test('pupitre: ninguna cara coplanaria visible compite por los píxeles de los marcos', () => {
  const cab = new CabInterior(new THREE.Scene(), { ...ON, cabFinish: true })
  const g = roomMeshes(cab)[3].mesh.geometry
  const p = g.getAttribute('position')
  const faces: { n: THREE.Vector3; a: THREE.Vector3[]; d: number; index: number }[] = []
  for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
    const a = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, g.index?.getX(i + k) ?? i + k))
    const n = new THREE.Triangle(a[0], a[1], a[2]).getNormal(new THREE.Vector3())
    if (n.z < 0.85 || n.y < 0.25 || a.some(v => v.y > -0.7)) continue
    faces.push({ a, n, d: n.dot(a[0]), index: i / 3 })
  }
  assert.ok(faces.length >= 16, 'la prueba ha de incluir los marcos')
  // Sólo pares coplanarios. Los triángulos que comparten un borde o una esquina son válidos.
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]
    for (const b of faces.slice(i + 1)) {
      if (f.n.dot(b.n) < 0.99999 || b.a.some(v => Math.abs(f.n.dot(v) - f.d) > 0.00005)) continue
      const separate = (a: THREE.Vector3[]) => a.some((v, k) => {
        const axis = a[(k + 1) % 3].clone().sub(v).cross(f.n).normalize()
        const A = f.a.map(p => axis.dot(p)), B = b.a.map(p => axis.dot(p))
        return Math.min(Math.max(...A), Math.max(...B)) - Math.max(Math.min(...A), Math.min(...B)) < 0.00001
      })
      assert.ok(separate(f.a) || separate(b.a), `solape de triángulos ${f.index} y ${b.index}`)
    }
  }
  cab.dispose()
})
