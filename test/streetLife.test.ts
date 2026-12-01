import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { Track, groundHeightAt } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { worldStream } from '../src/game/Rng.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { PARCEL, PARCEL_CROSSINGS, cityParcelStops, parcelAt } from '../src/game/terrainArt.ts'
import { AmbienceTrack } from '../src/game/zoneAmbience.ts'
import { KANBAN_APPROACH_BOX } from '../src/game/facadeLayout.ts'
import {
  ObstacleGrid,
  STREET,
  STREET_WALK_SPEED,
  StreetLife,
  BOARD_SIGHT,
  STREET_UNWALKABLE,
  inBoardSightline,
  planStreetSpots,
  streetGroundSampler,
  streetGroundWalkable,
  groundWalkable,
  lotMarked,
  streetDensity,
  zoneOfT,
  type StreetFrame,
  type StreetGround,
  type StreetSink,
} from '../src/game/streetLife.ts'
import { HybridPassengers021 } from '../src/game/HybridPassengers021.ts'
import { enforceHybridArtBudget } from '../src/game/art021Contract.ts'

// ————————————————————————————————————————————————————————————————
// The street that is lived in (D5-4, `?street`). What the acta's conditions
// ask of the pedestrians, on the real ring: nowhere near the rails, the
// platforms, the stations' volume or the level crossing; feet on the ground;
// a stride that matches the drawn walk; nobody appearing or leaving in view;
// no two neighbours in step; bounded writes and no allocation per frame; and
// never a figure of the 3D kit.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(here, '..', 'src', 'game', 'streetLife.ts'), 'utf8')
const track = new Track()
const L = track.getLength()
const markers = STATIONS.map((_, s) => track.markerFor(s).tFraction)

/** The approach boards as Scenery places them (500 / 250 / 100 before each marker, on the driver's left), in facadeShader's layout. */
function approachBoards(): { x: number; y: number; z: number; w: number }[] {
  const out: { x: number; y: number; z: number; w: number }[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let s = 0; s < STATIONS.length; s++) {
    const prev = markers[(s - 1 + STATIONS.length) % STATIONS.length]
    const gap = ((((markers[s] - prev) % 1) + 1) % 1) * L
    for (const d of [500, 250, 100]) {
      if (d > gap - 70) continue
      const t = markers[s] - d / L
      if (track.trenchDepthAt(t) > 0.5) continue
      track.pointAt(t, p)
      track.tangentAt(t, tg)
      const l = Math.hypot(tg.x, tg.z)
      out.push({ x: p.x, y: p.z, z: tg.x / l, w: tg.z / l })
    }
  }
  return out
}
const boards = approachBoards()

// A wall of boxes standing on the ground down one stretch, to prove the
// obstacle grid keeps people out of what stands there (and lets them walk
// under what hangs above their heads).
function testObstacles(): { grid: ObstacleGrid; wallT: [number, number] } {
  const s = STATIONS.findIndex((st) => st.id === 'nagoya')
  const t0 = markers[s] - 220 / L
  const t1 = markers[s] - 120 / L
  const meshes: THREE.Mesh[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let t = t0; t < t1; t += 2 / L) {
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    // Right side, 9–10 u out: a box taller than a person (a body inside it touches none of its walls).
    // Left side, the same distance: a sign plate hanging from 2.5 to 5 u (walk under it).
    for (const side of [1, -1] as const) {
      const lat = 9.5
      const x = p.x - tg.z * side * lat
      const z = p.z + tg.x * side * lat
      const g = groundHeightAt(p.y, lat)
      const piece = side > 0 ? new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.5, 1.2)) : new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.5))
      piece.position.set(x, g + (side > 0 ? 1.25 : 3.75), z)
      meshes.push(piece)
    }
  }
  return { grid: new ObstacleGrid(meshes, () => true), wallT: [t0, t1] }
}
const { grid, wallT } = testObstacles()
let draws = 0
const stream = worldStream('street-life')
// The ground as Game asks it: terrainArt.parcelAt with the district's mineral at the spot's t (the shader's twin).
const ambience = new AmbienceTrack(track.stationMarkers.map((m) => ({ tFraction: m.tFraction, district: STATIONS[m.index].theme.district, id: STATIONS[m.index].id })))
const mineralOf = (t: number) => ambience.sample(t).groundMineral.w
const FLAGS = { parcels: true, groundTone: true, lots5: true }
const ground = streetGroundSampler(track, mineralOf, FLAGS)!
const familyAt = ground
const spots = planStreetSpots(track, { blocked: (x, z, y, r) => grid.blocked(x, z, y, r), crossings: PARCEL_CROSSINGS, boards, ground, lotMarks: true }, () => (draws++, stream()))

test('D5-4 los dados de la calle: dos por candidato, pase lo que pase con él', () => {
  const perLane = Math.floor(L / STREET.pitch)
  assert.equal(draws, perLane * STREET.lanes.length * 2 * 2)
  assert.ok(spots.count > 1000, `${spots.count} sitios`)
  assert.ok(spots.runCount > 100)
})

test('D5-4 [lectura ferroviaria] ninguna plaza en el gálibo, el andén, el volumen de estación, el paso a nivel ni tras un cartel', () => {
  let violations = 0
  for (let i = 0; i < spots.count; i++) {
    const lat = Math.abs(spots.lateral[i])
    // > 4 u from the outer rail (the rails are ±0.53; everything here is past the 7.0 fence).
    if (lat - 0.6 < 4 || lat < STREET.innerMin) violations++
    const t = spots.t[i]
    for (const m of markers) {
      let d = t - m
      d -= Math.round(d)
      // The 70 m platform and its station volume, on BOTH sides (PLATFORM_GEOM and the cameras round it).
      if (Math.abs(d) * L < PLATFORM_GEOM.len / 2 + 3) violations++
    }
    for (const [cx, cz] of PARCEL_CROSSINGS) if (Math.hypot(spots.x[i] - cx, spots.z[i] - cz) < PARCEL.crossingClear + STREET.bodyR) violations++
    if (inBoardSightline(boards, spots.x[i], spots.z[i], STREET.bodyR)) violations++
  }
  assert.equal(violations, 0)
  // The box the loud signs keep out of, in the same layout: the twin is the shader's (the 袖看板 keep it, the people the board's sightline).
  assert.equal(KANBAN_APPROACH_BOX.ahead, 72)
})

test('D5-4 [lectura ferroviaria] el cartel de aproximación se lee: nadie en su rectángulo ampliado visto desde la cabina, a la distancia de lectura', () => {
  const B = BOARD_SIGHT
  const bd = boards[10]
  // Frame of the board: along the line and toward its side (the driver's left).
  const at = (a: number, l: number) => ({ x: bd.x + bd.z * a + bd.w * l, z: bd.y + bd.w * a - bd.z * l })
  // Right behind the board, in its line: refused. Beside the line on the other side, or far past it: the street.
  for (const [a, l, want] of [[6, 8.5, true], [-4, 7.5, true], [20, 11, true], [90, 9.5, false], [30, -9.5, false], [5, 30, false]] as const) {
    const q = at(a, l)
    assert.equal(inBoardSightline([bd], q.x, q.z, STREET.bodyR), want, `a=${a} l=${l}`)
  }
  // The rectangle it protects: the plate grown by half itself, from the eye distances the driver reads it at.
  assert.ok(B.eyes[0] >= 10 && B.eyes[B.eyes.length - 1] <= 36 && B.grow === 0.5)
})

test('D5-4 [acabado] nadie en un 畑 ni en un arrozal: el suelo que pinta parcelAt, el mismo que ve el sombreador', () => {
  let bad = 0
  for (let i = 0; i < spots.count; i++) {
    const p = familyAt(spots.x[i], spots.z[i], spots.t[i], spots.lateral[i])
    if (p.strength >= 0.5 && STREET_UNWALKABLE.includes(p.family)) bad++
    assert.equal(streetGroundWalkable(spots.x[i], spots.z[i], spots.lateral[i], (x, z, l) => familyAt(x, z, spots.t[i], l)), groundWalkable(p))
  }
  assert.equal(bad, 0)
  assert.ok(spots.refused.surface > 100, `${spots.refused.surface} rechazos por suelo`)
  assert.deepEqual([...STREET_UNWALKABLE].sort(), ['field', 'paddy'])
})

test('D5-4 [acabado] ni al borde de un arrozal o de un 畑: el suelo alrededor de cada plaza (a ±groundAround, a lo largo y a lo ancho) también se pisa', () => {
  // The blind look: «personas de pie sobre los arrozales inundados» (Nara), «figuras sobre los campos labrados» (Enoshima).
  // A sprite is 1.15 u wide and stands on its spot: a paddy 1 u away is what it stands in, to the eye.
  const d = STREET.groundAround
  assert.ok(d >= 1.5 && d <= 2)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  let bad = 0
  let checked = 0
  for (let i = 0; i < spots.count; i++) {
    const t = spots.t[i]
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    const side = spots.side[i]
    const lat = Math.abs(spots.lateral[i])
    // The plan's own four neighbours (along the line and across it), and the half-way points between.
    for (const [a, c] of [[d, 0], [-d, 0], [0, d], [0, -d], [d / 2, 0], [-d / 2, 0], [0, d / 2], [0, -d / 2]]) {
      const x = spots.x[i] + tg.x * a - tg.z * side * c
      const z = spots.z[i] + tg.z * a + tg.x * side * c
      if (!groundWalkable(ground(x, z, t + a / L, side * (lat + c)))) bad++
      checked++
    }
  }
  assert.ok(checked > 8000)
  assert.equal(bad, 0, `${bad} de ${checked} vecinos en un campo`)
  assert.ok(spots.refused.surface > 1000, `${spots.refused.surface} rechazos por suelo`)
})

/** A slot's feet height as the sink holds it. */
function sinkY(life: StreetLife, i: number): number {
  const sink = (life as unknown as { sink: StreetSink }).sink
  return sink.offsets[(sink.base + i) * 3 + 1]
}

/** Is the spot the middle of a marked car park: further than lotEdge from a joint, or at a joint whose four neighbours at groundAround are all marked lot too? */
function lotMiddle(g: (x: number, z: number, t: number, lat: number) => StreetGround, i: number, sp = spots): boolean {
  const lat = Math.abs(sp.lateral[i])
  const side = Math.sign(sp.lateral[i])
  const t = sp.t[i]
  const c = g(sp.x[i], sp.z[i], t, sp.lateral[i])
  if (!lotMarked(c, true)) return false
  if (c.edge > STREET.lotEdge) return true
  const tg = track.tangentAt(t, new THREE.Vector3()).setY(0).normalize()
  const d = STREET.groundAround
  for (const [along, across] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
    const nx = sp.x[i] + tg.x * along - tg.z * side * across
    const nz = sp.z[i] + tg.z * along + tg.x * side * across
    if (!lotMarked(g(nx, nz, (((t + along / L) % 1) + 1) % 1, side * (lat + across)), true)) return false
  }
  return true
}

test('D5-4 [acabado] en un aparcamiento marcado nadie está de pie en mitad de los cajones: por su borde, o caminando a través', () => {
  // The blind look: «gente de pie en medio de las plazas de un aparcamiento vacío» (Nishiki, Enoshima); the brief:
  // «en el borde/acera del solar o caminando por él». Revision: an inner joint (two stall cells, two rows of one car
  // park) is not its edge — the aisle at Enoshima.
  let edge = 0
  let middle = 0
  for (let i = 0; i < spots.count; i++) {
    const m = lotMiddle(ground, i)
    assert.equal(spots.walkOnly[i], m ? 1 : 0, `plaza ${i}: walkOnly ${spots.walkOnly[i]}, mitad de solar ${m}`)
    if (m) {
      middle++
      assert.ok(spots.run[i] >= 0, 'ninguna bici aparcada en mitad de un aparcamiento')
    } else if (lotMarked(ground(spots.x[i], spots.z[i], spots.t[i], spots.lateral[i]), true)) edge++
  }
  assert.equal(spots.refused.lot, middle)
  assert.ok(middle > 50, `${middle} plazas solo de paso en mitad de un aparcamiento`)
  assert.ok(edge > 0, `${edge} plazas en el borde de un aparcamiento marcado`)
  // Nobody stands on one: not on arriving, and a walker stopped there by the phases leaves the first frame unseen.
  let walkers = 0
  let stoodInView = 0
  for (const station of ['nishiki', 'enoshima', 'susukino', 'yokohama']) {
    const life = new StreetLife(spots, makeSink(), mulberry(29))
    const L2 = life as unknown as { spot: Int32Array; inView(f: StreetFrame, x: number, y: number, z: number): boolean; inWalkOnly(i: number): boolean }
    drive(life, 900, 40, station, (f) => {
      for (let i = 0; i < STREET.maxActive; i++) {
        const k = life.kindOf(i)
        if (k === 'walk' && L2.inWalkOnly(i)) walkers++
        if (k === 'stand' || k === 'bike') {
          const sp = L2.spot[i]
          if (sp >= 0) assert.equal(spots.walkOnly[sp], 0, `${station}: alguien de pie en la plaza ${sp}, en mitad de un aparcamiento`)
          else if (L2.inWalkOnly(i)) {
            const p = life.positionOf(i)
            assert.ok(L2.inView(f, p.x, sinkY(life, i), p.z), `${station}: un caminante parado en mitad de un aparcamiento sigue ahí fuera de la vista`)
            stoodInView++
          }
        }
      }
    })
  }
  assert.ok(walkers > 1000, `${walkers} caminantes cruzando aparcamientos`)
  console.log("RATIO", stoodInView, walkers); assert.ok(stoodInView < walkers / 20, `${stoodInView} frames de un parado a la vista frente a ${walkers} de caminantes`)
  // A gravel lot is marked only with D5-3's lots (its ropes), asphalt always; a faint parcel never.
  const asphalt = { strength: 1, family: 'asphalt', edge: 3, key: 0 }
  assert.ok(lotMarked(asphalt, false) && lotMarked(asphalt, true))
  assert.ok(!lotMarked({ strength: 1, family: 'gravel', edge: 3, key: 0 }, false))
  assert.ok(!lotMarked({ strength: 0.3, family: 'asphalt', edge: 3, key: 0 }, true))
})

test('D5-4 [acabado] dos aparcamientos contiguos: la junta entre ellos es el centro del aparcamiento, su borde es el que da a la acera', () => {
  // A ring of asphalt car parks in cells of 10 u along the line, from 9.5 u out: every along-the-line joint is between
  // two car parks, and the only outer edge is the verge by the fence.
  const CELL = 10
  const IN = 9.5
  const lots = (_x: number, _z: number, t: number, lateral: number): StreetGround => {
    const al = Math.abs(lateral)
    if (al < IN) return { strength: 0, family: 'meadow', edge: IN - al, key: 1 }
    const s = (((t * L) % L) + L) % L
    const f = s / CELL - Math.floor(s / CELL)
    return { strength: 1, family: 'asphalt', edge: Math.min(f * CELL, (1 - f) * CELL, al - IN), key: 2 }
  }
  const plan = planStreetSpots(track, { blocked: () => false, crossings: [], boards: [], ground: lots, lotMarks: true }, worldStream('street-life'))
  let joint = 0
  let curb = 0
  for (let i = 0; i < plan.count; i++) {
    const al = Math.abs(plan.lateral[i])
    if (al < IN) continue
    const s = plan.t[i] * L
    const f = s / CELL - Math.floor(s / CELL)
    const atJoint = Math.min(f, 1 - f) * CELL <= STREET.lotEdge
    // Within lotEdge of a joint and within groundAround of the verge: the curb, somebody may stand there.
    if ((al - IN <= STREET.lotEdge || atJoint) && al - STREET.groundAround < IN) {
      assert.equal(plan.walkOnly[i], 0, `el bordillo a ${al.toFixed(2)} u es de pie`)
      curb++
    } else {
      // Further in, at an inner joint or not: only to walk through.
      assert.equal(plan.walkOnly[i], 1, `a ${al.toFixed(2)} u (junta interior: ${atJoint}) nadie se queda de pie`)
      if (atJoint) joint++
    }
  }
  assert.ok(joint > 100, `${joint} plazas en juntas interiores, todas de paso`)
  assert.ok(curb > 100, `${curb} plazas en el bordillo`)
})

test('D5-4 el suelo de la calle es el que pinta el terreno: sin mineral con ?groundtone=off y en trinchera, ninguno con ?parcels=off, y las paradas urbanas con ?lots', () => {
  // TWIN of nearRow.ts' mineralAt (nearRowLife): the same three conditions.
  const NEAR_ROW = readFileSync(join(here, '..', 'src', 'game', 'nearRow.ts'), 'utf8')
  assert.match(NEAR_ROW, /if \(!GFX\.groundTone\) return 0/)
  assert.match(NEAR_ROW, /if \(track\.trenchDepthAt\(t\) > 0\.4\) m = 0/)
  assert.match(NEAR_ROW, /parcel: GFX\.parcels \?/)
  assert.match(SOURCE, /if \(!flags\.groundTone\) return 0/)
  assert.match(SOURCE, /if \(track\.trenchDepthAt\(t\) > 0\.4\) m = 0/)
  assert.match(SOURCE, /if \(!flags\.parcels\) return undefined/)
  // Game hands it GFX itself, as the cars get it.
  const GAME = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')
  assert.match(GAME, /ground: streetGroundSampler\(this\.track, \(t\) => this\.ambience\.sample\(t\)\.groundMineral\.w, GFX\)/)
  assert.match(GAME, /lotMarks: GFX\.lots5/)
  assert.ok(!/paved:/.test(GAME), 'no queda el muestreador viejo')
  // ?parcels=off: nothing painted, nothing to ask.
  assert.equal(streetGroundSampler(track, mineralOf, { ...FLAGS, parcels: false }), undefined)
  // ?groundtone=off: every point is asked with mineral 0, whatever the district — the mineral is not even looked up.
  const calls: number[] = []
  const toneOff = streetGroundSampler(track, (t) => (calls.push(t), mineralOf(t)), { ...FLAGS, groundTone: false })!
  const lotsOff = streetGroundSampler(track, mineralOf, { ...FLAGS, lots5: false })!
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const stops = cityParcelStops(STATIONS.map((st, i) => {
    const t = track.markerFor(i).tFraction
    track.pointAt(t, p)
    return { x: p.x, z: p.z, s: t * L, district: st.theme.district }
  }))
  let differs = 0
  let urbanMatters = 0
  let trench = 0
  for (let k = 0; k < 6000; k++) {
    // Mid-bin (4 u), where the sampler's mineral is the track's own at that t.
    const s = (Math.floor(((k + 0.5) / 6000) * L / 4) + 0.5) * 4
    const t = s / L
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    const lat = 10 + (k % 5) * 2.5
    const x = p.x - tg.z * lat
    const z = p.z + tg.x * lat
    const a = toneOff(x, z, t, lat)
    assert.equal(a.family, parcelAt(x, z, 0, lat, s, 0, { urban: stops }).family)
    const on = ground(x, z, t, lat)
    if (on.family !== a.family) differs++
    const inTrench = track.trenchDepthAt(t) > 0.4
    const m = inTrench ? 0 : mineralOf(t)
    if (inTrench) trench++
    assert.equal(on.family, parcelAt(x, z, m, lat, s, 0, { urban: stops }).family)
    // With ?lots the city stops turn a mineral 畑 into gravel; without them it stays a 畑 — the sampler takes the stops.
    const without = parcelAt(x, z, m, lat, s, 0, {}).family
    if (on.family !== without) urbanMatters++
    assert.equal(lotsOff(x, z, t, lat).family, without)
  }
  assert.equal(calls.length, 0, 'con ?groundtone=off ni se pregunta el mineral')
  assert.ok(differs > 100, `el mineral cambia el suelo (${differs})`)
  assert.ok(trench > 10, `${trench} muestras en trinchera`)
  assert.ok(urbanMatters > 0, 'las paradas urbanas cambian algún 畑 por grava')
})

test('D5-4 [acabado] lo que está en pie aparta a la gente; lo que cuelga por encima de la cabeza, no', () => {
  const [t0, t1] = wallT
  let right = 0
  let left = 0
  for (let i = 0; i < spots.count; i++) {
    // Clear of the wall's two ends, where a body may stand beside the last box.
    if (spots.t[i] < t0 + 3 / L || spots.t[i] > t1 - 3 / L) continue
    if (Math.abs(Math.abs(spots.lateral[i]) - 9.5) > 0.6 + STREET.laneJitter) continue
    if (spots.side[i] > 0) right++
    else left++
  }
  assert.equal(right, 0, 'nadie dentro de la caja a la altura del cuerpo')
  assert.ok(left > 0, 'bajo un rótulo a 4 m sí se camina')
})

test('D5-4 [acabado] pies en el suelo: 10.000 posiciones a ±0,05 u de groundHeightAt', () => {
  const p = new THREE.Vector3()
  let worst = 0
  let n = 0
  for (let r = 0; r < spots.runCount && n < 10000; r++) {
    const start = spots.runStart[r]
    const len = spots.runLength[r]
    for (let k = 0; k + 1 < len && n < 10000; k++) {
      for (const u of [0, 0.37, 0.71]) {
        const a = start + k
        const b = start + k + 1
        const y = spots.y[a] + (spots.y[b] - spots.y[a]) * u
        const t = spots.t[a] + (spots.t[b] - spots.t[a]) * u
        const lat = Math.abs(spots.lateral[a] + (spots.lateral[b] - spots.lateral[a]) * u)
        track.pointAt(t, p)
        worst = Math.max(worst, Math.abs(y - groundHeightAt(p.y, lat)))
        n++
      }
    }
  }
  assert.ok(n >= 10000, `${n} colocaciones`)
  assert.ok(worst <= 0.05, `peor ${worst.toFixed(3)} u`)
})

test('D5-4 [acabado] la zancada: velocidad = paso dibujado ±15 %, ningún ciclo por debajo de 0,3 s', () => {
  const cycle = STREET.frames / STREET.frameRate
  assert.ok(cycle >= 0.3, `ciclo de ${cycle.toFixed(3)} s`)
  // The shader that draws them: 4 walk frames at 7.5/s, 2 idle at 1.7/s (Passengers.ts).
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  assert.match(PASSENGERS, /2\.0 \+ mod\(floor\(uTime \* 7\.5 \+ aData\.z \* 7\.0\), 4\.0\)/)
  assert.match(PASSENGERS, /mod\(floor\(uTime \* 1\.7 \+ aData\.z\), 2\.0\)/)
  assert.ok(2 / 1.7 >= 0.3)
  const matched = STREET.stride / cycle
  assert.ok(Math.abs(STREET_WALK_SPEED / matched - 1) < 1e-9)
  assert.ok(STREET.speedJitter <= 0.15)
})

// ——— The simulation ———

function makeSink(): StreetSink {
  const n = 10 + STREET.maxActive
  return { offsets: new Float32Array(n * 3), data: new Float32Array(n * 3), misc: new Float32Array(n * 2), base: 10, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5] }
}

/** A cab running the ring at `kmh` (×SPEED_SCALE 0.32, Train.ts), from just after `station`. */
/**
 * The cab (eye 3.15 over the rail, looking along the line) or, with `orbit`,
 * the outside view exactly as Game.updateCamera lays it: an orbit of
 * EXT_DISTANCE 36 round the consist's point, 2.8 over it, at the given pitch
 * (0.42 the default, 0.18–0.95 its fence) and yaw (the rear three-quarter by
 * default). `urbanity` may be a number or a ramp over the frame index.
 */
function drive(
  life: StreetLife,
  frames: number,
  kmh: number,
  station: string,
  check: (f: StreetFrame, next: StreetFrame, w: ReturnType<StreetLife['update']>) => void,
  urbanity: number | ((k: number) => number) = 1,
  orbit?: { pitch: number; yaw?: number },
  night = 0,
) {
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.1, 9000)
  const speed = (kmh / 3.6) * 0.32
  const dt = 1 / 60
  let t = markers[STATIONS.findIndex((s) => s.id === station)] + 60 / L
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const urbanityAt = typeof urbanity === 'number' ? () => urbanity : urbanity
  const frameAt = (tt: number, k: number): StreetFrame => {
    track.pointAt(tt, p)
    track.tangentAt(tt, tg)
    if (orbit) {
      // Game.ts: normal (tz, 0, −tx), dist = 36·cos(pitch), height = 36·sin(pitch), focus 2.8 over the point.
      const yaw = orbit.yaw ?? -(Math.PI - 0.55)
      const n = new THREE.Vector3(tg.z, 0, -tg.x).normalize()
      const dist = 36 * Math.cos(orbit.pitch)
      const focus = new THREE.Vector3(p.x, p.y + 2.8, p.z)
      cam.position.copy(focus).addScaledVector(n, Math.cos(yaw) * dist).addScaledVector(tg, Math.sin(yaw) * dist)
      cam.position.y += 36 * Math.sin(orbit.pitch)
      cam.lookAt(focus)
    } else {
      cam.position.set(p.x, p.y + 3.15, p.z)
      cam.lookAt(p.x + tg.x, p.y + 3.1, p.z + tg.z)
    }
    cam.updateMatrixWorld()
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    return { dt, eye: cam.position.clone(), eyeT: tt, urbanity: urbanityAt(k), frustum: fr, rightX: right.x, rightZ: right.z, night }
  }
  let cur = frameAt(t, 0)
  for (let k = 0; k < frames; k++) {
    const next = frameAt(t + (speed * dt) / L, k + 1)
    const w = life.update(cur)
    check(cur, next, w)
    cur = next
    t += (speed * dt) / L
  }
}

test('D5-4 [acabado] 2.000 frames a 80 km/h: ninguna alta ni baja en el frustum a menos de 108 u, nunca dos vecinos al paso, escrituras acotadas', () => {
  let recycled = 0
  for (const station of ['yokohama', 'chukagai', 'fushimi-inari']) {
    const sink = makeSink()
    const life = new StreetLife(spots, sink, mulberry(7))
    let events = 0
    let violations = 0
    let phaseClashes = 0
    let maxWrites = 0
    let frames = 0
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
    drive(life, 2000, 80, station, (f, next, w) => {
      frames++
      maxWrites = Math.max(maxWrites, w.vec3Writes)
      if (!w.reseeded) {
        for (let e = 0; e < life.eventCount; e++) {
          events++
          // Seen now or on the next frame (the frustum the street read is one frame old in the game)?
          for (const fr of [f, next]) {
            sphere.center.set(life.events[e * 3], life.events[e * 3 + 1] + 0.9, life.events[e * 3 + 2])
            if (sphere.center.distanceTo(fr.eye) < STREET.lodDistance && fr.frustum!.intersectsSphere(sphere)) violations++
          }
        }
        assert.equal(life.eventCount, w.appeared + w.left)
      }
      // Two walkers within 10 u never in the same phase.
      for (let i = 0; i < STREET.maxActive; i++) {
        if (life.kindOf(i) !== 'walk') continue
        const a = life.positionOf(i)
        for (let j = i + 1; j < STREET.maxActive; j++) {
          if (life.kindOf(j) !== 'walk' || life.phaseOf(j) !== life.phaseOf(i)) continue
          const b = life.positionOf(j)
          if (Math.hypot(a.x - b.x, a.z - b.z) < STREET.phaseRadius) phaseClashes++
        }
      }
      assert.ok(life.activeCount <= STREET.maxActive)
    })
    assert.equal(frames, 2000)
    recycled += events
    assert.equal(violations, 0, `${station}: ${violations} altas o bajas a la vista`)
    assert.equal(phaseClashes, 0, `${station}: ${phaseClashes} parejas al paso`)
    assert.ok(maxWrites <= 120, `${station}: ${maxWrites} escrituras vec3 en un frame`)
  }
  assert.ok(recycled > 50, `la calle se recicla (${recycled} altas y bajas)`)
})

test('D5-4 [acabado] la vista exterior (cabeceo 0,42 y 0,95) con la urbanidad bajando: nadie se va ni aparece a la vista', () => {
  // The departure test once put its sphere at the EYE's height: from the cab (3.15 over the rail) that is almost a
  // body's, but from the orbit (up to 34 u up, looking down) the figures on screen counted as out of view and left
  // in front of the player whenever the density fell (the review: 25 departures in view at pitch 0.42).
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
  // The density falls from all the slots to the floor and climbs again: the street both sheds and takes people.
  const ramp = (k: number) => (k < 600 ? 1 - 0.6 * (k / 600) : k < 1200 ? 0.4 : 0.4 + 0.6 * ((k - 1200) / 800))
  let left = 0
  for (const pitch of [0.42, 0.95]) {
    for (const station of ['nagoya', 'yokohama', 'dotonbori']) {
      const life = new StreetLife(spots, makeSink(), mulberry(11))
      let violations = 0
      drive(life, 2000, 40, station, (f, next, w) => {
        if (w.reseeded) return
        left += w.left
        for (let e = 0; e < life.eventCount; e++) {
          for (const fr of [f, next]) {
            sphere.center.set(life.events[e * 3], life.events[e * 3 + 1] + 0.9, life.events[e * 3 + 2])
            if (sphere.center.distanceTo(fr.eye) < STREET.lodDistance && fr.frustum!.intersectsSphere(sphere)) violations++
          }
        }
      }, ramp, { pitch })
      assert.equal(violations, 0, `cabeceo ${pitch}, ${station}: ${violations} altas o bajas a la vista`)
    }
  }
  assert.ok(left > 20, `la rampa de urbanidad despide gente (${left} bajas)`)
})

test('D5-4 [acabado] nadie anda sin moverse: un tramo de menos de minWalkRun plazas tiene gente de pie, no caminantes', () => {
  let short = 0
  for (let r = 0; r < spots.runCount; r++) if (spots.runLength[r] < STREET.minWalkRun) short++
  assert.ok(short > 50, `el plan real tiene tramos cortos (${short})`)
  assert.ok(STREET.minWalkRun >= 2)
  let walkers = 0
  let onShort = 0
  for (const station of ['yokohama', 'nagoya', 'susukino']) {
    const life = new StreetLife(spots, makeSink(), mulberry(13))
    drive(life, 600, 60, station, () => {
      for (let i = 0; i < STREET.maxActive; i++) {
        if (life.kindOf(i) !== 'walk') continue
        walkers++
        // Its run, by the spot it stands nearest (a walker is always between two spots of its own run).
        const run = (life as unknown as { run: Int32Array }).run[i]
        if (spots.runLength[run] < STREET.minWalkRun) onShort++
      }
    })
  }
  assert.ok(walkers > 1000)
  assert.equal(onShort, 0, `${onShort} caminantes en un tramo corto`)
  // Every arrival on a walkway rolls the same dice up to its decision, whatever the run's length: a walker that cannot
  // walk there still draws its way and its pace (revision: the short run used to skip those two).
  const two = { ...spots, count: 4, x: Float32Array.of(0, 2.5, 5, 7.5), y: new Float32Array(4), z: new Float32Array(4), t: new Float32Array(4), side: Int8Array.of(1, 1, 1, 1), lateral: Float32Array.of(9, 9, 9, 9), run: Int32Array.of(0, 1, 1, 1), bikes: new Int32Array(0), runStart: Int32Array.of(0, 1), runLength: Int32Array.of(1, 3), runCount: 2, walkOnly: new Uint8Array(4) }
  const dice = (spot: number) => {
    let n = 0
    // row, scale, walks (0.9: it would walk), then whatever follows; 0.5 for everything else.
    const seq = [0.5, 0.5, 0.9]
    const life = new StreetLife(two, makeSink(), () => (n < seq.length ? seq[n++] : (n++, 0.5)))
    const f: StreetFrame = { dt: 1 / 60, eye: new THREE.Vector3(0, 3, -50), eyeT: 0, urbanity: 1, frustum: null, rightX: 1, rightZ: 0, night: 0 }
    const placed = (life as unknown as { spawn(i: number, spot: number, f: StreetFrame): boolean }).spawn(0, spot, f)
    return { n, kind: placed ? life.kindOf(0) : null }
  }
  const shortRun = dice(0)
  const longRun = dice(1)
  assert.equal(shortRun.kind, 'stand')
  assert.equal(longRun.kind, 'walk')
  // The long walker: row, scale, walks, way, pace, its phase's start (6). The short one: the same five, then the
  // stander's frame and flip (7): the dice up to the way and the pace are the same count.
  assert.equal(longRun.n, 6)
  assert.equal(shortRun.n, 7)
})

test('D5-4 de noche no sale ninguna bici: en una acera a oscuras se leía como un trasto (Dōtonbori de noche)', () => {
  let dayBikes = 0
  let nightBikes = 0
  for (const station of ['dotonbori', 'nagoya', 'susukino']) {
    for (const night of [0, 1]) {
      const life = new StreetLife(spots, makeSink(), mulberry(19))
      let people = 0
      drive(life, 300, 40, station, () => {
        for (let i = 0; i < STREET.maxActive; i++) {
          const k = life.kindOf(i)
          if (k === 'bike') {
            if (night) nightBikes++
            else dayBikes++
          } else if (k) people++
        }
      }, 1, undefined, night)
      // The people are all still there: the slots a bicycle would take go to them.
      assert.ok(people > 300 * 60, `${station}, noche ${night}: ${people}`)
    }
  }
  assert.ok(dayBikes > 0, 'de día sí hay bicis aparcadas')
  assert.equal(nightBikes, 0)
  assert.ok(STREET.bikeNight > 0 && STREET.bikeNight < 1)
})

test('D5-4 [acabado] cada caminante va a la velocidad de su zancada (±15 %): lo que de verdad recorre entre dos frames', () => {
  const sink = makeSink()
  const life = new StreetLife(spots, sink, mulberry(3))
  let checked = 0
  let turns = 0
  const prev = new Map<number, { x: number; z: number }>()
  drive(life, 300, 60, 'nagoya', (f, _n, w) => {
    for (let i = 0; i < STREET.maxActive; i++) {
      if (life.kindOf(i) !== 'walk') {
        prev.delete(i)
        continue
      }
      const p = life.positionOf(i)
      const q = prev.get(i)
      // A walker turning at the end of its walkway moves less on that one frame; a reseed moves everyone, and a slot
      // recycled this frame (w.appeared) is somebody else.
      if (q && !w.reseeded && w.appeared === 0 && w.left === 0) {
        const v = Math.hypot(p.x - q.x, p.z - q.z) / f.dt
        // Never faster than the stride allows; slower only on the frame it reaches its walkway's end and turns.
        assert.ok(v / STREET_WALK_SPEED - 1 <= 0.15, `recorre ${v.toFixed(3)} u/s frente a ${STREET_WALK_SPEED.toFixed(3)}`)
        if (v / STREET_WALK_SPEED < 0.85) turns++
        checked++
      }
      prev.set(i, { x: p.x, z: p.z })
    }
  })
  assert.ok(checked > 1000, `${checked} pasos medidos`)
  assert.ok(turns / checked < 0.03, `${turns} de ${checked} frames por debajo de la zancada (los giros al final de la acera)`)
})

test('D5-4 [acabado] una calle, no una concentración: nunca más de clusterMax personas alrededor de quien aparece', () => {
  const sink = makeSink()
  const life = new StreetLife(spots, sink, mulberry(5))
  let worst = 0
  drive(life, 2, 0, 'nishiki', () => {
    for (let i = 0; i < STREET.maxActive; i++) {
      if (!life.kindOf(i)) continue
      const a = life.positionOf(i)
      let n = 0
      for (let j = 0; j < STREET.maxActive; j++) {
        if (j === i || !life.kindOf(j)) continue
        const b = life.positionOf(j)
        if (Math.hypot(a.x - b.x, a.z - b.z) < STREET.clusterRadius) n++
      }
      worst = Math.max(worst, n)
    }
  })
  // Each newcomer saw fewer than clusterMax round it; those after it may join, so a group of a few, never a crowd.
  assert.ok(worst <= 2 * STREET.clusterMax, `${worst} vecinos a menos de ${STREET.clusterRadius} u`)
})

test('D5-4 la densidad sigue la urbanidad del ojo: un suelo para Kioto, todas las plazas en el centro', () => {
  assert.equal(streetDensity(1), 1)
  assert.equal(streetDensity(0), STREET.densityFloor)
  assert.ok(streetDensity(0.5) > streetDensity(0.2))
  // One source of truth with the sound (Diego): neither reads the ground's lookahead.
  const AUDIO = readFileSync(join(here, '..', 'src', 'audio', 'AudioEngine.ts'), 'utf8')
  for (const src of [SOURCE, AUDIO]) {
    assert.ok(!/GROUND_NIGHT_LOOKAHEAD|groundNightAt/.test(src))
  }
  const GAME = readFileSync(join(here, '..', 'src', 'game', 'Game.ts'), 'utf8')
  assert.match(GAME, /eyeT: viewT,\s*urbanity: this\.zoneUrbanity,/)
  assert.match(GAME, /audio\.setStreet\(this\.zoneUrbanity\)/)
  // …and zoneUrbanity is the ambience at the EYE's t.
  assert.match(GAME, /const zone = this\.ambience\.sample\(viewT\)\s*\n\s*this\.zoneUrbanity = zone\.urbanity/)
})

test('D5-4 cero asignaciones por frame: el camino de cada frame no crea nada', () => {
  // The per-frame path of StreetLife (update → step / reseed and the helpers they call) builds no object, array or closure.
  const cls = SOURCE.slice(SOURCE.indexOf('export class StreetLife'))
  const body = cls.slice(cls.indexOf('  update(f: StreetFrame)'))
  assert.ok(!/\bnew\s/.test(body), 'ningún new')
  assert.ok(!/=\s*\[|\(\s*\[|=>\s*\{|\bfunction\b|\.map\(|\.filter\(|\.slice\(|\{\s*\.\.\./.test(body), 'ningún array, closure ni objeto literal')
  // The same writes object every frame.
  const sink = makeSink()
  const life = new StreetLife(spots, sink, mulberry(1))
  const first: unknown[] = []
  drive(life, 5, 60, 'nagoya', (_f, _n, w) => first.push(w))
  assert.ok(first.every((w) => w === first[0]))
  // …and the owner of the attribute (Passengers.updateStreet) hands it one frame object and one range object, made once.
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  const upd = PASSENGERS.slice(PASSENGERS.indexOf('  private updateStreet('))
  const method = upd.slice(0, upd.indexOf('\n  }\n') + 4)
  assert.ok(method.length > 200)
  assert.ok(!/\bnew\s/.test(method), 'ningún new en updateStreet')
  assert.ok(!/update\(\{|addUpdateRange\(|=\s*\[|=>\s*\{|\{\s*\.\.\./.test(method), 'ningún objeto literal ni addUpdateRange (que mete un objeto nuevo)')
  assert.match(method, /street\.update\(f\)/)
  assert.match(method, /ranges\.push\(this\.streetRange\)/)
})

test('D5-4 [presupuesto] la calle nunca pasa al kit 3D: aModel = 0 en todas sus plazas, informe híbrido idéntico', () => {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  const N = STATIONS.length
  const WAITING = 18
  const STAFF_BASE = N * WAITING + 10
  const TOTAL = STAFF_BASE + N
  const frames = STATIONS.map((_, s) => {
    const p = track.pointAt(markers[s])
    const tg = track.tangentAt(markers[s])
    return { origin: p, xAxis: new THREE.Vector3(tg.z, 0, -tg.x), zAxis: tg, side: STATIONS[s].doorSide === 'left' ? 1 : -1 }
  })
  const build = (total: number) => {
    const off = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
    const data = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
    const misc = new THREE.InstancedBufferAttribute(new Float32Array(total * 2).fill(1), 2)
    return { hybrid: new HybridPassengers021(scene, camera, total, WAITING, STAFF_BASE, off, data, misc, frames), off, data, misc }
  }
  const today = build(TOTAL)
  const full = build(TOTAL + STREET.maxActive)
  assert.deepEqual(full.hybrid.report, today.hybrid.report)
  enforceHybridArtBudget(full.hybrid.report, true)
  // Fill the street's block (everyone walking, right next to the eye) and let the hybrid decide.
  const sink: StreetSink = { offsets: full.off.array as Float32Array, data: full.data.array as Float32Array, misc: full.misc.array as Float32Array, base: TOTAL, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5] }
  const life = new StreetLife(spots, sink, mulberry(5))
  drive(life, 30, 0, 'susukino', () => full.hybrid.update(1 / 60))
  assert.ok(life.activeCount > 0)
  for (let i = TOTAL; i < TOTAL + STREET.maxActive; i++) assert.equal(full.hybrid.representation[i], 0)
})

test('D5-4 los peatones son dinámicos (fuera de la huella del mundo) y solo existen con ?street', () => {
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  assert.match(PASSENGERS, /sprites\.userData\.dynamic = true/)
  assert.match(PASSENGERS, /shadows\.userData\.dynamic = true/)
  assert.match(PASSENGERS, /this\.total = TOTAL \+ \(street \? STREET\.maxActive : 0\)/)
  assert.match(PASSENGERS, /street = GFX\.streetLife/)
  // Bicycles are drawn into the sheet only with the street on: the sheet of ?street=off is today's.
  assert.match(PASSENGERS, /makePassengerSheet\(false, street\)/)
})

test('D5-4 la zona de calle: barrios con frente de calle y los bordes de autor de Susukino y Nishiki', () => {
  const zones = new Set<string>()
  for (let i = 0; i < spots.count; i += 7) zones.add(STATIONS[zoneOfT(markers, spots.t[i])].id)
  for (const id of ['susukino', 'nishiki', 'nagoya', 'dotonbori']) assert.ok(zones.has(id), id)
  for (const id of ['nara', 'kiyomizu', 'takayama']) assert.ok(!zones.has(id), id)
})

/** mulberry32: a seeded stand-in for the street's Math.random, so a test run is repeatable. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
