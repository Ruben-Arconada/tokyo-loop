import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HOUSE_ART_SIZE,
  HOUSE_BAY_M,
  HOUSE_PLAIN_U,
  HOUSE_SPREAD_ATTRIBUTE,
  HOUSE_UPPER_V0,
  HOUSE_WALL_EMISSIVE_FRAGMENT,
  HOUSE_WALL_FRAGMENT_DECL,
  HOUSE_WALL_MAP_FRAGMENT,
  HOUSE_WALL_VERTEX,
  HOUSE_WALL_VERTEX_DECL,
  MID_TILE,
  QUIET_TILE,
  houseBays,
  houseStoreys,
  paintHouseArt,
} from '../src/game/houseArt.ts'
import { HOUSE_STYLE_ATTRIBUTE } from '../src/game/houseWall.ts'

// ————————————————————————————————————————————————————————————————
// The EDI-03 house wall. What has to hold for it to read as a house and not
// as a tiling accident: the blank bays and the lid really sample plain wall,
// the exposed timber belongs to the quiet variant only, the glow lives inside
// the windows, the plaster is no darker than the 0.2.3 wall it replaces, and
// the metric layout gives every house the right number of storeys.
// ————————————————————————————————————————————————————————————————

const art = paintHouseArt()
const S = HOUSE_ART_SIZE
const px = (buf: Uint8ClampedArray, u: number, v: number) => {
  const x = Math.min(S - 1, Math.floor(u * S))
  const y = Math.min(S - 1, Math.floor(v * S))
  const o = (y * S + x) * 4
  return [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]
}
// sRGB bytes → relative luminance, the way the screen will weigh them.
const lin = (c: number) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const luma = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
/** The 0.2.3 wall's base colour, #c7bfb2. */
const LEGACY_BASE = luma([0xc7, 0xbf, 0xb2])

test('la pintura es determinista y opaca', () => {
  const again = paintHouseArt()
  assert.deepEqual(again.quiet, art.quiet)
  assert.deepEqual(again.mid, art.mid)
  assert.deepEqual(again.glow, art.glow)
  for (const buf of [art.quiet, art.mid, art.glow]) {
    assert.equal(buf.length, S * S * 4)
    for (let i = 3; i < buf.length; i += 4) assert.equal(buf[i], 255)
  }
})

test('el sombreado se hornea en las dos teselas existentes y conserva la máscara de luz', () => {
  const flat = paintHouseArt(false)
  assert.equal(art.size, 128)
  assert.equal(art.quiet.byteLength, flat.quiet.byteLength)
  assert.equal(art.mid.byteLength, flat.mid.byteLength)
  assert.deepEqual(art.glow, flat.glow)
  const change = (tile: 'quiet' | 'mid', u: number, v: number) =>
    luma(px(art[tile], u, v)) - luma(px(flat[tile], u, v))
  // The head and reveals sit in shade while the sill catches the sky.
  for (const [tile, { window: w }] of [['quiet', QUIET_TILE], ['mid', MID_TILE]] as const) {
    assert.ok(change(tile, 0.35, w.v1 - 0.02) < 0)
    assert.ok(change(tile, w.u0 + 0.02, 0.55) < 0)
    assert.equal(change(tile, 0.5, 0.9), 0)
  }
  assert.ok(change('mid', 0.5, MID_TILE.sill.v0 + 0.01) > 0)
  assert.ok(change('mid', 0.5, MID_TILE.sill.v0 - 0.01) < 0)
  assert.equal(change('mid', HOUSE_PLAIN_U, MID_TILE.sill.v0 - 0.01), 0)
})

test('la columna lisa que leen las bahías ciegas y la tapa es pared lisa en las dos variantes', () => {
  // Every height from the batten up (quiet) / the footing up (mid), the
  // column must be plaster / render: no window, no post, no beam pixel
  // other than the beam band itself, which runs the whole bay on purpose.
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    const q = px(art.quiet, HOUSE_PLAIN_U, v)
    const inBeam = v >= QUIET_TILE.beam.v0 && v < QUIET_TILE.beam.v1
    if (v >= QUIET_TILE.battenTop && !inBeam) assert.ok(luma(q) >= LEGACY_BASE, `quiet v=${v.toFixed(3)} ${q}`)
    const m = px(art.mid, HOUSE_PLAIN_U, v)
    if (v >= MID_TILE.footingTop && v < MID_TILE.trim.v0) assert.ok(luma(m) >= LEGACY_BASE * 0.95, `mid v=${v.toFixed(3)} ${m}`)
  }
  // And no glow anywhere down that column.
  for (let y = 0; y < S; y++) {
    const g = px(art.glow, HOUSE_PLAIN_U, (y + 0.5) / S)
    assert.equal(g[0], 0)
    assert.equal(g[1], 0)
  }
  // The lid samples (PLAIN_U, 0.95): plain wall in both.
  assert.ok(luma(px(art.quiet, HOUSE_PLAIN_U, 0.95)) >= LEGACY_BASE)
  assert.ok(luma(px(art.mid, HOUSE_PLAIN_U, 0.95)) > 0.3)
})

test('los pilares vistos son solo de la variante quiet', () => {
  const edge = QUIET_TILE.post / 2
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S
    assert.ok(luma(px(art.quiet, edge, v)) < 0.15, `quiet post at v=${v.toFixed(3)}`)
    assert.ok(luma(px(art.quiet, 1 - edge, v)) < 0.15, `quiet post at v=${v.toFixed(3)}`)
    if (v >= MID_TILE.footingTop && v < MID_TILE.trim.v0) {
      assert.ok(luma(px(art.mid, edge, v)) > 0.5, `mid has no post at v=${v.toFixed(3)}`)
    }
  }
})

test('el yeso y el revoco no oscurecen la pared respecto a 0.2.3', () => {
  // Mean over the plain field above the window head, where neither variant
  // has anything but wall: the "sunlit house wall ≥ 120" gate starts here.
  for (const buf of [art.quiet, art.mid]) {
    let sum = 0
    let n = 0
    for (let y = Math.ceil(QUIET_TILE.beam.v1 * S) + 1; y < Math.floor(MID_TILE.trim.v0 * S); y++) {
      for (let x = Math.ceil(QUIET_TILE.post * S) + 1; x < S - Math.ceil(QUIET_TILE.post * S) - 1; x++) {
        sum += luma(px(buf, (x + 0.5) / S, (y + 0.5) / S))
        n++
      }
    }
    assert.ok(sum / n >= LEGACY_BASE, `${sum / n} vs ${LEGACY_BASE}`)
  }
})

test('la luz de noche vive dentro de las ventanas', () => {
  const inside = (u: number, v: number, r: { u0: number; u1: number; v0: number; v1: number }) => u >= r.u0 && u < r.u1 && v >= r.v0 && v < r.v1
  let quietLit = 0
  let midLit = 0
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S
      const v = (y + 0.5) / S
      const [r, g] = px(art.glow, u, v)
      if (r > 0) {
        assert.ok(inside(u, v, QUIET_TILE.window), `shoji glow outside the window at ${u},${v}`)
        quietLit++
      }
      if (g > 0) {
        assert.ok(inside(u, v, MID_TILE.window), `sash glow outside the window at ${u},${v}`)
        midLit++
      }
    }
  }
  // And there is a window's worth of it: more than half of each opening.
  const area = (r: { u0: number; u1: number; v0: number; v1: number }) => (r.u1 - r.u0) * (r.v1 - r.v0) * S * S
  assert.ok(quietLit > area(QUIET_TILE.window) * 0.5)
  assert.ok(midLit > area(MID_TILE.window) * 0.5)
})

test('los pisos salen del alero real de cada volumen de Scenery', () => {
  // Single-storey main volumes: h = 3.1..4.1. Nikai: (3.1..4.1) × 1.72.
  // L-plan wings: 0.74 h. (Scenery.buildHouseRows.)
  for (let h = 3.1; h <= 4.1001; h += 0.05) {
    assert.equal(houseStoreys(h), 1, `main ${h}`)
    assert.equal(houseStoreys(h * 1.72), 2, `nikai ${h * 1.72}`)
    assert.equal(houseStoreys(h * 0.74), 1, `wing ${h * 0.74}`)
  }
  // The upper storey starts above the skirting so no board shows on it.
  assert.equal(HOUSE_UPPER_V0, QUIET_TILE.battenTop)
})

test('las ventanas tienen tamaño de ventana en cualquier cara', () => {
  // Faces from an L-plan wing's 2.4 m to a 8.5 m front: the quiet window is
  // (u1 - u0) of a bay, and a bay is width / bays.
  for (let w = 2.4; w <= 8.5; w += 0.1) {
    const bays = houseBays(w)
    assert.ok(bays >= 1)
    const bay = w / bays
    assert.ok(bay > HOUSE_BAY_M * 0.66 && bay < HOUSE_BAY_M * 1.5, `bay ${bay} at ${w}`)
    const win = bay * (QUIET_TILE.window.u1 - QUIET_TILE.window.u0)
    assert.ok(win > 0.7 && win < 1.7, `window ${win} m wide on a ${w} m face`)
  }
  assert.equal(houseBays(0.5), 1)
})

test('el texto del shader no deja plantillas sin resolver y declara lo que usa', () => {
  const all = HOUSE_WALL_VERTEX_DECL + HOUSE_WALL_VERTEX + HOUSE_WALL_FRAGMENT_DECL + HOUSE_WALL_MAP_FRAGMENT + HOUSE_WALL_EMISSIVE_FRAGMENT
  assert.ok(!all.includes('${'))
  assert.ok(!/undefined|NaN/.test(all))
  // The attributes the builder writes are the ones the shader declares.
  assert.ok(HOUSE_WALL_VERTEX_DECL.includes(`attribute float ${HOUSE_STYLE_ATTRIBUTE};`))
  assert.ok(HOUSE_WALL_VERTEX_DECL.includes(`attribute float ${HOUSE_SPREAD_ATTRIBUTE};`))
  // Derived from the instance matrix, never from an instance index: the
  // sectoriser re-packs instances into new meshes and indices move.
  assert.match(HOUSE_WALL_VERTEX, /instanceMatrix\[3\]\.xz/)
  assert.ok(!/gl_InstanceID/.test(all))
})
