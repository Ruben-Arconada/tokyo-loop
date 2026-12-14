import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { Track } from '../src/game/Track.ts'
import { worldStream } from '../src/game/Rng.ts'
import { seasonalColor } from '../src/game/Seasons.ts'
import {
  FUJI,
  FUJI_CLEAR,
  FUJI_SHARE,
  LEGACY_PEAKS_MAX,
  RANGE_GAPS,
  RIDGE_LAYERS,
  RIDGE_TRIANGLES,
  fujiElevation,
  lineViewpoints,
  makeRidgeGeometry,
  rangeInstances,
  RidgePainter,
  RIDGE_RAW_EPS,
  RIDGE_EYE_MOVE,
  RIDGE_TEX_ROWS,
  ridgeAir,
  crestVertices,
  SKYLINE_REACH,
  ridgeCorners,
  ridgeElevation,
  ridgeHidesFuji,
  ridgeShade,
  ridgeTexel,
  RIDGE_FOOT_FADE,
  RIDGE_SKY_TOP,
  domeAt,
  skyFloor,
  type DomeColours,
  ridgeOnFuji,
  segmentCrossesFootprint,
  sharesFrameWithFuji,
  tunnelPortals,
} from '../src/game/ridgeLayout.ts'

// ————————————————————————————————————————————————————————————————
// The far range (D2-3, second commit), on the real ring with the default
// seed: the terrain dice it must not move, the budget it must not exceed,
// and the three things it must not do to the horizon.
// ————————————————————————————————————————————————————————————————

const track = new Track()
const views = lineViewpoints(track)

function counted(name: 'terrain' | 'ridge') {
  const rng = worldStream(name)
  const c = { calls: 0 }
  return { rng: () => (c.calls++, rng()), c }
}

/** The 47-stop route leaves one extra cluster outside the coast and hill gaps (104 + 15 rolls). */
const TERRAIN_CALLS = 119

const terrainOff = counted('terrain')
const off = rangeInstances(track, terrainOff.rng, null)
const terrainOn = counted('terrain')
const on = rangeInstances(track, terrainOn.rng, worldStream('ridge'))
const ridge = on.ridge!

test('la cordillera no mueve los dados del terreno: mismas llamadas, mismo orden, con y sin ella', () => {
  assert.equal(terrainOff.c.calls, TERRAIN_CALLS)
  assert.equal(terrainOn.c.calls, TERRAIN_CALLS)
  // Same order too: the stream after the range is at the same place in both.
  assert.equal(terrainOff.rng(), terrainOn.rng())
  assert.ok(off.placed.length <= LEGACY_PEAKS_MAX)
})

test('presupuesto: una sola malla, ≤ +4k triángulos netos sobre los conos de la candidata', () => {
  const geo = makeRidgeGeometry()
  assert.equal(geo.getIndex()!.count / 3, RIDGE_TRIANGLES)
  const cone = new THREE.ConeGeometry(1, 1, 9)
  const coneTri = cone.getIndex()!.count / 3
  const net = on.placed.length * RIDGE_TRIANGLES - off.placed.length * coneTri
  assert.ok(net <= 4000, `+${net} triángulos`)
  assert.ok(on.placed.length >= 60, `${on.placed.length} lomos: tiene que leerse continua`)
})

test('tres capas: cada una más lejos, más alta y más clara', () => {
  for (let i = 1; i < RIDGE_LAYERS.length; i++) {
    assert.ok(RIDGE_LAYERS[i].out[0] > RIDGE_LAYERS[i - 1].out[1])
    assert.ok(RIDGE_LAYERS[i].height[1] > RIDGE_LAYERS[i - 1].height[1])
    assert.ok(RIDGE_LAYERS[i].light > RIDGE_LAYERS[i - 1].light)
    // …and further into the air, by day, at the golden and the blue hour and at night.
    for (const k of [0, 1, 2]) assert.ok(RIDGE_LAYERS[i].air[k] >= RIDGE_LAYERS[i - 1].air[k])
  }
  // The golden and the blue hour take every layer further into the haze than noon; night goes back to the candidate's (no air).
  for (const L of RIDGE_LAYERS) {
    assert.ok(L.air[1] > L.air[0])
    assert.equal(L.air[2], 0)
  }
  // Every planted instance carries its layer's colour band.
  ridge.footprints.forEach((f, i) => {
    const hsl = { h: 0, s: 0, l: 0 }
    ridge.instances[i].color.getHSL(hsl)
    const L = RIDGE_LAYERS[f.layer]
    assert.ok(hsl.l >= L.light - 0.01 && hsl.l <= L.light + 0.04, `capa ${f.layer}: l=${hsl.l.toFixed(3)}`)
  })
})

test('Yui (c): ninguna capa más clara que el cielo inmediatamente encima, y las tres suben de valor hacia él — a cualquier hora, en las cuatro estaciones', () => {
  // The range is drawn unlit and unfogged as (instance taken `air` toward
  // white) × gain × skyFloor (ridgeShade), each ridge against the floor up to
  // the highest its crest stands from the eye (RidgePainter). So the claim is
  // checked against ANY sky the dome can draw, not three hand-copied hours:
  // 400 skies with random stops (linear), band colours and sun lean (output)
  // — noon, 17:30, 18:30, night and every grey of the overcast are among
  // them — with the band on and off (air=legacy). For every season's repaint
  // of every layer, its darkest and palest instance, at the sun heights of
  // noon, the golden hour, the blue hour and the night, and for crests
  // standing anywhere from the horizon to RIDGE_SKY_TOP: the pixel is at or
  // under the dome, channel by channel, at every elevation up to where that
  // crest stands, with or without the sun's lean; and each layer is never
  // darker than the one in front of it under the same sky.
  let seed = 0x2c1b3c6d
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  const rgb = () => [rnd(), rnd(), rnd()]
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  const layers = (season: 'spring' | 'summer' | 'autumn' | 'winter') =>
    RIDGE_LAYERS.map((layer) =>
      [0, 0.04].flatMap((hueJ) =>
        [0, 0.03].map((lightJ) => {
          const base = new THREE.Color().setHSL(layer.hue + hueJ, layer.sat, layer.light + lightJ)
          const c = seasonalColor('mountain', season, 0, base.r, base.g, base.b)
          return [c.r, c.g, c.b]
        }),
      ),
    )
  const bySeason = (['spring', 'summer', 'autumn', 'winter'] as const).map(layers)
  const suns = [0.8, 0.15, -0.28, -0.8]
  const tops = [0.02, 0.06, 0.11, RIDGE_SKY_TOP]
  for (let k = 0; k < 400; k++) {
    const dome: DomeColours = { bottom: rgb(), mid: rgb(), top: rgb(), horizon: rgb(), sunTint: rgb(), band: k % 5 === 0 ? 0 : 1 }
    for (const top of tops) {
      const floor = skyFloor(dome, top)
      const skies: number[][] = []
      for (let h = 0; h <= top + 1e-9; h += 0.005) skies.push(domeAt(dome, h), domeAt(dome, h, true))
      for (const sunY of suns) {
        for (const ls of bySeason) {
          let prevMax = -1
          ls.forEach((variants, li) => {
            const air = ridgeAir(li, sunY)
            let lo = Infinity
            let hi = -Infinity
            for (const v of variants) {
              const out = ridgeShade(v, floor, air)
              for (const sky of skies) out.forEach((ch, i) => assert.ok(ch <= sky[i] + 1e-9, `capa ${li} más clara que el cielo (cielo ${k}, cima ${top}, sol ${sunY})`))
              lo = Math.min(lo, lum(out))
              hi = Math.max(hi, lum(out))
            }
            assert.ok(lo >= prevMax - 1e-9, `capa ${li} más oscura que la de delante (cielo ${k}, sol ${sunY})`)
            prevMax = hi
          })
        }
      }
    }
  }
})

test('el pie de cada lomo se funde con la banda de bruma (no flota sobre la llanura velada), la cresta es la de ridgeShade', () => {
  let seed = 0x51f15e
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  for (let k = 0; k < 200; k++) {
    const c = [rnd(), rnd(), rnd()]
    const floor = [rnd(), rnd(), rnd()]
    const horizon = floor.map((f) => f + (1 - f) * rnd())
    const air = rnd()
    const crest = ridgeShade(c, floor, air)
    ridgeTexel(c, floor, horizon, 0, air).forEach((v, i) => assert.ok(Math.abs(v - horizon[i]) < 1e-9, 'el pie es la banda'))
    for (const v of [RIDGE_FOOT_FADE, 0.7, 1]) ridgeTexel(c, floor, horizon, v, air).forEach((x, i) => assert.ok(Math.abs(x - crest[i]) < 1e-9, 'la cresta es ridgeShade'))
    for (let v = 0; v <= 1; v += 0.05) {
      ridgeTexel(c, floor, horizon, v, air).forEach((x, i) => assert.ok(x <= Math.max(crest[i], horizon[i]) + 1e-9 && x >= Math.min(crest[i], horizon[i]) - 1e-9))
    }
  }
})

// ——— RidgePainter: the same class Scenery.paintRidge calls every frame ————————

/** A sky as the dome's uniforms hold it ({r,g,b} objects). */
function uniformSky(seed: number) {
  let s = seed
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  const c = () => ({ r: 0.1 + rnd() * 0.8, g: 0.1 + rnd() * 0.8, b: 0.1 + rnd() * 0.8 })
  return { bottom: c(), mid: c(), top: c(), horizon: c(), sunTint: c(), band: 1, sunY: 0.15 }
}
type USky = ReturnType<typeof uniformSky>
const asDome = (u: USky): DomeColours => {
  const a = (c: { r: number; g: number; b: number }) => [c.r, c.g, c.b]
  return { bottom: a(u.bottom), mid: a(u.mid), top: a(u.top), horizon: a(u.horizon), sunTint: a(u.sunTint), band: u.band }
}
const ridgesFor = () => ridge.footprints.map((f, i) => ({ layer: f.layer, matrix: ridge.instances[i].matrix }))
const colourArray = () => {
  const a = new Float32Array(ridge.instances.length * 3)
  ridge.instances.forEach((inst, i) => a.set([inst.color.r, inst.color.g, inst.color.b], i * 3))
  return a
}
function paint(p: RidgePainter, u: USky, eye: THREE.Vector3, colours: Float32Array, version: number, texels: Uint8Array) {
  return p.update(u.bottom, u.mid, u.top, u.horizon, u.sunTint, u.band, u.sunY, eye.x, eye.y, eye.z, colours, version, texels)
}

test('Marco: con las mismas entradas el pintor no evalúa la cúpula ni repinta; bajo el umbral tampoco repinta', () => {
  const p = new RidgePainter(ridgesFor())
  const colours = colourArray()
  const texels = new Uint8Array(p.count * RIDGE_TEX_ROWS * 4)
  const u = uniformSky(7)
  const eye = views[100].clone()
  assert.equal(paint(p, u, eye, colours, 0, texels), true, 'la primera vez pinta')
  const s0 = { ...p.stats }
  // Same floats, same eye, same season: a thousand frames, no dome pass, no measure, no repaint.
  for (let f = 0; f < 1000; f++) assert.equal(paint(p, u, eye, colours, 0, texels), false)
  assert.deepEqual(p.stats, s0)
  // Under the raw thresholds, and the eye inside RIDGE_EYE_MOVE: still no dome pass.
  const nudged: USky = { ...u, bottom: { ...u.bottom, r: u.bottom.r + RIDGE_RAW_EPS.stop * 0.9 }, horizon: { ...u.horizon, g: u.horizon.g - RIDGE_RAW_EPS.band * 0.9 }, sunY: u.sunY + RIDGE_RAW_EPS.sunY * 0.9 }
  const eye2 = eye.clone().add(new THREE.Vector3(RIDGE_EYE_MOVE * 0.6, 0, 0))
  assert.equal(paint(p, nudged, eye2, colours, 0, texels), false)
  assert.deepEqual(p.stats, s0)
  // Past the raw threshold but under a quarter of an 8-bit step on screen: the dome is looked at, nothing is repainted.
  const drift: USky = { ...u, mid: { ...u.mid, g: u.mid.g + RIDGE_RAW_EPS.stop * 3 } }
  assert.equal(paint(p, drift, eye, colours, 0, texels), false)
  assert.equal(p.stats.floorPasses, s0.floorPasses + 1)
  assert.equal(p.stats.repaints, s0.repaints)
  // …and what it kept is what a full repaint would write now, to the byte.
  const fresh = new RidgePainter(ridgesFor())
  const ref = new Uint8Array(texels.length)
  paint(fresh, drift, eye, colours, 0, ref)
  let worst = 0
  for (let i = 0; i < ref.length; i++) worst = Math.max(worst, Math.abs(ref[i] - texels[i]))
  assert.ok(worst <= 1, `${worst} niveles de diferencia`)
  // A real change of sky, and a seasonal repaint, do repaint.
  assert.equal(paint(p, uniformSky(8), eye, colours, 0, texels), true)
  assert.equal(paint(p, uniformSky(8), eye, colours, 1, texels), true)
  assert.equal(p.stats.repaints, s0.repaints + 2)
})

test('Marco: Scenery.paintRidge solo pasa los uniforms al pintor: ni suelo del cielo, ni arrays, ni closures, ni objetos por frame', () => {
  const src = readFileSync(new URL('../src/game/Scenery.ts', import.meta.url), 'utf8')
  const start = src.indexOf('  private paintRidge(')
  assert.ok(start > 0, 'paintRidge existe')
  const body = src.slice(start, src.indexOf('\n  }\n', start))
  assert.ok(body.includes('r.painter.update('), 'llama al mismo RidgePainter.update que estos tests')
  for (const banned of ['skyFloor', 'ridgeTexel', '=>', '.map(', '.forEach(', '.every(', '[...', '{ ', 'new ']) assert.ok(!body.includes(banned), `paintRidge contiene «${banned}»`)
})

test('el pintor escribe lo que dice ridgeTexel con el suelo del cielo hasta la cima de cada lomo, y ningún vértice de cresta sobresale de esa cima vista desde el ojo', () => {
  const p = new RidgePainter(ridgesFor())
  const colours = colourArray()
  const texels = new Uint8Array(p.count * RIDGE_TEX_ROWS * 4)
  const eyes = [views[0], views[137], views[311], new THREE.Vector3(views[200].x, views[200].y + 60, views[200].z)]
  eyes.forEach((eye, k) => {
    const u = uniformSky(100 + k)
    u.sunY = [0.8, 0.15, -0.28, -0.8][k]
    paint(p, u, eye, colours, k, texels)
    const d = asDome(u)
    const n = p.count
    for (let i = 0; i < n; i++) {
      const top = p.skyTopOf(i)
      const cv = crestVertices(ridge.instances[i].matrix)
      for (let v = 0; v < cv.length; v += 3) {
        const dy = cv[v + 1] - eye.y
        assert.ok(dy / Math.hypot(cv[v] - eye.x, cv[v + 2] - eye.z, dy) <= top + 1e-9, `lomo ${i} sobresale de su cima`)
      }
      const floor = skyFloor(d, top)
      const c = [colours[i * 3], colours[i * 3 + 1], colours[i * 3 + 2]]
      for (let row = 0; row < RIDGE_TEX_ROWS; row++) {
        const want = ridgeTexel(c, floor, d.horizon, row / (RIDGE_TEX_ROWS - 1), ridgeAir(ridge.footprints[i].layer, u.sunY))
        for (let ch = 0; ch < 3; ch++) assert.equal(texels[(row * n + i) * 4 + ch], Math.round(Math.min(1, Math.max(0, want[ch])) * 255), `texel ${i}/${row}`)
      }
    }
  })
})

test('una capa más lejana nunca se pinta contra un cielo más claro que la de delante en el mismo rumbo (si no, sale más oscura)', () => {
  const p = new RidgePainter(ridgesFor())
  const colours = colourArray()
  const texels = new Uint8Array(p.count * RIDGE_TEX_ROWS * 4)
  let checked = 0
  for (let vi = 0; vi < views.length; vi += 23) {
    const eye = views[vi]
    paint(p, uniformSky(vi + 1), eye, colours, vi, texels)
    const bearing = (i: number) => Math.atan2(ridge.footprints[i].cz - eye.z, ridge.footprints[i].cx - eye.x)
    for (let i = 0; i < p.count; i++) {
      for (let j = 0; j < p.count; j++) {
        if (ridge.footprints[j].layer <= ridge.footprints[i].layer) continue
        const d = Math.abs(Math.atan2(Math.sin(bearing(i) - bearing(j)), Math.cos(bearing(i) - bearing(j))))
        if (d > 0.05) continue
        checked++
        assert.ok(p.skyTopOf(i) >= p.skyTopOf(j), `capa ${ridge.footprints[i].layer} con cima ${p.skyTopOf(i)} delante de una ${ridge.footprints[j].layer} con ${p.skyTopOf(j)}`)
      }
    }
  }
  assert.ok(checked > 50, `${checked} pares comprobados`)
})

test('ninguna cresta pasa de RIDGE_SKY_TOP vista desde la vía: el suelo del cielo se toma hasta ahí', () => {
  // From the cab eye (the lowest of the three cameras, so the steepest view up).
  let worst = 0
  for (const f of ridge.footprints) {
    for (const v of views) worst = Math.max(worst, Math.sin(ridgeElevation(f, v)))
  }
  assert.ok(worst <= RIDGE_SKY_TOP, `cresta a h=${worst.toFixed(3)}`)
})

test('la cordillera nunca queda delante del cinturón de torres (Marunouchi)', () => {
  // Every ridge's front foot behind the furthest skyline tower, measured to the NEAREST point of the line.
  const ring: THREE.Vector3[] = []
  for (let i = 0; i < 4000; i++) ring.push(track.pointAt(i / 4000))
  for (const f of ridge.footprints) {
    for (const [x, z] of ridgeCorners(f)) {
      let d = Infinity
      for (const p of ring) d = Math.min(d, Math.hypot(p.x - x, p.z - z))
      assert.ok(d >= SKYLINE_REACH, `esquina a ${d.toFixed(0)} u de la vía < ${SKYLINE_REACH.toFixed(0)}`)
    }
  }
})

test('se respetan los arcos abiertos de la bahía y de la colina', () => {
  for (const f of ridge.footprints) {
    // Nearest point of the line to the ridge.
    let best = 0
    let bd = Infinity
    for (let i = 0; i < 2000; i++) {
      const p = track.pointAt(i / 2000)
      const d = (p.x - f.cx) ** 2 + (p.z - f.cz) ** 2
      if (d < bd) {
        bd = d
        best = i / 2000
      }
    }
    // The anchor's own t is jittered by under one slot, so allow a slot's slack at the edges.
    const slack = 0.012
    assert.ok(!(best > RANGE_GAPS.bay[0] + slack && best < RANGE_GAPS.bay[1] - slack), `lomo en la bahía (t=${best})`)
    assert.ok(!(best > RANGE_GAPS.hill[0] + slack && best < RANGE_GAPS.hill[1] - slack), `lomo en la colina (t=${best})`)
  }
})

test('Fuji sigue siendo único: ningún lomo pasa del 70 % de su altura aparente donde comparten encuadre, ninguno lo tapa ni pisa su falda', () => {
  let shared = 0
  for (const f of ridge.footprints) {
    assert.ok(!ridgeOnFuji(f), 'en la falda de Fuji')
    for (const v of views) {
      assert.ok(!ridgeHidesFuji(f, v), `tapa a Fuji desde (${v.x.toFixed(0)}, ${v.z.toFixed(0)})`)
      if (!sharesFrameWithFuji(f, v)) continue
      shared++
      assert.ok(ridgeElevation(f, v) <= FUJI_SHARE * fujiElevation(v) + 1e-6, 'más alto que el 70 % de Fuji')
    }
  }
  assert.ok(shared > 0, 'la regla se ha ejercido')
  assert.ok(FUJI_CLEAR > 1500)
  // The rule bites: a ridge put straight in front of Fuji from Dōtonbori is refused.
  const v = new THREE.Vector3(-1296, 3.4, 1916)
  const dir = Math.atan2(FUJI.z - v.z, FUJI.x - v.x)
  const planted = { cx: v.x + Math.cos(dir) * 600, cz: v.z + Math.sin(dir) * 600, ax: -Math.sin(dir), az: Math.cos(dir), length: 400, depth: 200, baseY: -8, topY: 120, layer: 0 }
  assert.ok(ridgeHidesFuji(planted, v))
})

test('ningún lomo tapa la boca del túnel desde la cabina (de 150 a 1000 u antes de cada portal)', () => {
  const L = track.getLength()
  for (const tp of tunnelPortals(track)) {
    const portal = track.pointAt(((tp % 1) + 1) % 1)
    for (const sign of [-1, 1]) {
      for (let d = 150; d <= 1000; d += 25) {
        const eye = track.pointAt((((tp + (sign * d) / L) % 1) + 1) % 1)
        for (const f of ridge.footprints) assert.ok(!segmentCrossesFootprint(f, eye, portal))
      }
    }
  }
  // The check bites: a ridge laid across the line of sight is caught.
  const a = { x: 0, z: 0 }
  const b = { x: 0, z: 500 }
  assert.ok(segmentCrossesFootprint({ cx: 0, cz: 250, ax: 1, az: 0, length: 100, depth: 40, baseY: 0, topY: 50, layer: 0 }, a, b))
  assert.ok(!segmentCrossesFootprint({ cx: 200, cz: 250, ax: 1, az: 0, length: 100, depth: 40, baseY: 0, topY: 50, layer: 0 }, a, b))
})
