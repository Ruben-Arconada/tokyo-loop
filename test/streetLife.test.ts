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
import { CORRIDOR } from '../src/game/corridorLayout.ts'
import {
  ObstacleGrid,
  STREET,
  STREET_WALK_SPEED,
  StreetLife,
  streetCapacity,
  BOARD_SIGHT,
  STREET_UNWALKABLE,
  inBoardSightline,
  planStreetSpots,
  streetGroundSampler,
  streetGroundWalkable,
  groundWalkable,
  lotMarked,
  streetDensity,
  streetCorridorMask,
  quietStreetZone,
  STREET_QUIET,
  zoneOfT,
  type StreetFrame,
  type StreetGround,
  type StreetSink,
} from '../src/game/streetLife.ts'
import { SCHOOL, fileRunMin, probesInARow } from '../src/game/streetLife.ts'
import { veilWorld, veilMeshes, type VeilPiece } from './support/veilWorld.ts'
import { roofLike, boardMayMeet } from '../src/game/streetLife.ts'
import { ObstacleGridRef, inBoardSightlineRef, planStreetSpotsRef, streetGroundSamplerRef } from './support/streetPlanReference.ts'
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
/** The nearest a quiet zone's path comes to the line: the nearer fence, a body behind it. */
const QUIET_PATH_MIN = Math.min(CORRIDOR.fence.right, -CORRIDOR.fence.left) + STREET_QUIET.pathBehindFence - STREET.laneJitter * STREET_QUIET.pathJitter - 1e-4
const SOURCE = readFileSync(join(here, '..', 'src', 'game', 'streetLife.ts'), 'utf8')
// The road, wall and pedestrian surveys stay at grade below the railway.
const railway = new Track()
const track = new Track(railway)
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
      if (railway.trenchDepthAt(t) > 0.5) continue
      railway.pointAt(t, p)
      railway.tangentAt(t, tg)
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
    // (A quiet zone's path is pressed to its railway fence instead: STREET_QUIET.pathBehindFence behind it.)
    if (lat - 0.6 < 4 || lat < (spots.quiet[i] ? QUIET_PATH_MIN : STREET.innerMin)) violations++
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

test('una señal protege hasta el límite de peatones visibles sin despoblar una curva de vuelta', () => {
  const board = { x: 0, y: 0, z: 1, w: 0 }
  const eye = Math.max(...BOARD_SIGHT.eyes)
  const linedUp = (along: number) => inBoardSightline([board], along, -BOARD_SIGHT.lateral * (eye + along) / eye, STREET.bodyR)
  assert.ok(linedUp(0))
  assert.ok(linedUp(STREET.radius - eye - 5))
  assert.equal(linedUp(1500), false)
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

test('Tokio: la acera comparte el trazado horizontal y conserva su cota bajo el viaducto', () => {
  const tokyo = STATIONS.findIndex(s => s.placeId === 'tokyo')
  const middle = (markers[tokyo] + markers[tokyo + 1]) / 2
  for (const d of [-100, 0, 100]) {
    const t = middle + d / L
    const rail = railway.pointAt(t), street = track.pointAt(t)
    assert.equal(street.x, rail.x)
    assert.equal(street.z, rail.z)
    assert.equal(street.y, 0)
    assert.equal(track.gradeYAt(t), 0)
    assert.ok(rail.y > street.y + 3)
  }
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
  assert.match(GAME, /planStreetSpots\(\s*this\.streetTrack,/)
  assert.match(GAME, /ground: streetGroundSampler\(this\.streetTrack, \(t\) => this\.ambience\.sample\(t\)\.groundMineral\.w, GFX\)/)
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
  // A range still in the list has not gone up (a step with no draw between, as the capture harness settles a
  // pose): it grows to cover the new writes, never replaces them (revision: a reseed's people never drawn).
  assert.match(method, /Math\.min\(this\.streetRange\.start, from\)/)
  assert.match(method, /Math\.max\(this\.streetRange\.start \+ this\.streetRange\.count, to\) - start/)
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
  // The block as Passengers sizes it with life or children (streetCapacity: 120), the children's rows after the staff's.
  const cap = streetCapacity(true, true)
  const full = build(TOTAL + cap)
  assert.deepEqual(full.hybrid.report, today.hybrid.report)
  enforceHybridArtBudget(full.hybrid.report, true)
  // Fill the street's block (people and files of schoolchildren, right next to the eye) and let the hybrid decide.
  const sink: StreetSink = { offsets: full.off.array as Float32Array, data: full.data.array as Float32Array, misc: full.misc.array as Float32Array, base: TOTAL, peopleRows: 8, bikeRow: 8, bikeFrames: [1, 5], kidRows: [9, 10] }
  let kids = 0
  let top = 0
  for (const station of ['susukino', 'nishiki']) {
    const life = new StreetLife(spots, sink, mulberry(5), { life: true, kids: true })
    assert.equal(life.cap, cap)
    // School time (7:48): the files are out.
    const update = life.update.bind(life)
    life.update = (f) => update({ ...f, hour: 7.8, bustle: 1 })
    drive(life, 120, 0, station, () => {
      full.hybrid.update(1 / 60)
      kids = Math.max(kids, life.kidCount)
      for (let i = 0; i < cap; i++) if (life.kindOf(i)) top = Math.max(top, i)
      for (let i = TOTAL; i < TOTAL + cap; i++) assert.equal(full.hybrid.representation[i], 0)
    })
    assert.ok(life.activeCount > 0)
  }
  assert.ok(kids >= 3, `${kids} niños`)
  assert.ok(top >= STREET.maxActive, `la plaza ${top}: las 15 de más (105–119) también se ejercen`)
})

test('D5-4 los peatones son dinámicos (fuera de la huella del mundo) y solo existen con ?street', () => {
  const PASSENGERS = readFileSync(join(here, '..', 'src', 'game', 'Passengers.ts'), 'utf8')
  assert.match(PASSENGERS, /sprites\.userData\.dynamic = true/)
  assert.match(PASSENGERS, /shadows\.userData\.dynamic = true/)
  // The block is the street's capacity: the published 105, or 120 with life or children (streetCapacity).
  assert.match(PASSENGERS, /this\.total = TOTAL \+ \(street \? streetCapacity\(this\.lifeOn, this\.kidsOn\) : 0\)/)
  assert.match(PASSENGERS, /street = GFX\.streetLife/)
  // Both dry and wet sheets respect the same street, child and style toggles.
  assert.match(PASSENGERS, /makePassengerSheet\(false, street, this\.kidsOn, this\.illustrated\)/)
  assert.match(PASSENGERS, /makePassengerSheet\(true, this\.streetOn, this\.kidsOn, this\.illustrated\)/)
})

test('D5-4 la zona de calle: barrios con frente de calle y los bordes de autor de Susukino y Nishiki (?npclife=off: nada en las zonas tranquilas)', () => {
  let rolls = 0
  const s2 = worldStream('street-life')
  const published = planStreetSpots(track, { blocked: (x, z, y, r) => grid.blocked(x, z, y, r), crossings: PARCEL_CROSSINGS, boards, ground, lotMarks: true }, () => (rolls++, s2()), { quiet: false })
  assert.equal(rolls, draws, 'los mismos dados, dos por candidato')
  const zones = new Set<string>()
  for (let i = 0; i < published.count; i += 7) zones.add(STATIONS[zoneOfT(markers, published.t[i])].id)
  for (const id of ['susukino', 'nishiki', 'nagoya', 'dotonbori']) assert.ok(zones.has(id), id)
  for (const id of ['nara', 'kiyomizu', 'takayama']) assert.ok(!zones.has(id), id)
  assert.equal(published.quiet.reduce((a, b) => a + b, 0), 0)
  assert.equal(published.bucketQuiet.reduce((a, b) => a + b, 0), 0)
  // The path of the quiet zones only adds spots: every other spot is the published one, to the bit.
  const keep: number[] = []
  for (let i = 0; i < spots.count; i++) if (!spots.quiet[i]) keep.push(i)
  assert.equal(keep.length, published.count)
  for (let q = 0; q < keep.length; q++) {
    const i = keep[q]
    assert.ok(spots.x[i] === published.x[q] && spots.z[i] === published.z[q] && spots.t[i] === published.t[q] && spots.lateral[i] === published.lateral[q], `plaza ${q}`)
    assert.equal(spots.run[i] < 0, published.run[q] < 0)
  }
  // …and the obstacle mask of the published street is the one it always had.
  const off = streetCorridorMask(track, false)
  const on = streetCorridorMask(track, true)
  const p = new THREE.Vector3()
  for (let k = 0; k < 2000; k++) {
    track.pointAt(k / 2000, p)
    if (off(p.x + 9, p.z)) assert.ok(on(p.x + 9, p.z))
    if (quietStreetZone(zoneOfT(markers, k / 2000))) assert.ok(on(p.x + 9, p.z), 'el camino tranquilo pregunta por lo que hay en pie')
  }
})


/** A railway fence (a thin box 20 u long, tagged as Trackside tags its chunks) on both sides of the track between t0 and t1. */
function fenceMeshes(t0: number, t1: number): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  for (let t = t0; t < t1; t += 20 / L) {
    track.pointAt(t + 10 / L, p)
    track.tangentAt(t + 10 / L, tg)
    tg.y = 0
    tg.normalize()
    for (const side of [1, -1] as const) {
      const lat = side > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.26, CORRIDOR.fence.height, 20))
      m.position.set(p.x - tg.z * side * lat, groundHeightAt(p.y, lat) + CORRIDOR.fence.height / 2, p.z + tg.x * side * lat)
      m.rotation.y = Math.atan2(tg.x, tg.z)
      m.userData.semanticGroup = 'veg-corridor'
      out.push(m)
    }
  }
  return out
}

test('rejilla: junto al camino tranquilo, un raíl largo en diagonal cierra solo lo que toca (no su caja); hardOnly no lo ve', () => {
  // A 20 u rail at 45°, soft, as the corridor's.
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 20))
  rail.position.set(0, 0.6, 0)
  rail.rotation.y = Math.PI / 4
  rail.userData.semanticGroup = 'veg-corridor'
  const coarseMask = () => true
  const fineMask = Object.assign(() => true, { fine: () => true })
  const coarse = new ObstacleGrid([rail], coarseMask, () => true)
  const fine = new ObstacleGrid([rail], fineMask, () => true)
  // 1 u square off the rail, in the middle of its box.
  const ox = Math.SQRT1_2, oz = -Math.SQRT1_2
  assert.ok(coarse.blocked(ox * 1.2, oz * 1.2, 0, STREET.bodyR), 'la caja publicada lo cierra todo')
  assert.ok(!fine.blocked(ox * 1.2, oz * 1.2, 0, STREET.bodyR), 'el triángulo deja pasar a 1,2 u')
  assert.ok(fine.blocked(ox * 0.4, oz * 0.4, 0, STREET.bodyR), 'pero no a quien lo toca')
  assert.ok(fine.blocked(5 * Math.SQRT1_2, 5 * Math.SQRT1_2, 0, 0.15), 'sobre el raíl, a 5 u de su centro')
  assert.ok(!fine.blocked(0, 0, 0, STREET.bodyR, true), 'hardOnly no ve lo blando')
  // Only the corridor's groups are kept as triangles: a hedge elsewhere keeps its box.
  const hedge = rail.clone()
  hedge.userData = { semanticGroup: 'scrub' }
  assert.ok(new ObstacleGrid([hedge], fineMask, () => true).blocked(ox * 1.2, oz * 1.2, 0, STREET.bodyR))
  // With ?npclife=off the mask has no `fine`: the published grid.
  assert.equal(streetCorridorMask(track, false).fine, undefined)
  assert.equal(typeof streetCorridorMask(track, true).fine, 'function')
})

test('zonas tranquilas: el camino va pegado a la valla, solo donde hay valla, y los dados no cambian', () => {
  // Fence down the whole of Takayama's zone (outside its station), nowhere else.
  const s = STATIONS.findIndex((st) => st.id === 'takayama')
  const prev = markers[(s - 1 + STATIONS.length) % STATIONS.length]
  const gap = ((((markers[s] - prev) % 1) + 1) % 1) * L
  const t0 = markers[s] - (gap / 2 - 5) / L
  const t1 = markers[s] - STREET.stationHalf / L
  const fences = fenceMeshes(t0, t1)
  const mask = streetCorridorMask(track, true)
  const fineGrid = new ObstacleGrid(fences, mask, () => true)
  let rolls = 0
  const s2 = worldStream('street-life')
  const plan = planStreetSpots(track, { blocked: (x, z, y, r) => fineGrid.blocked(x, z, y, r), crossings: PARCEL_CROSSINGS, boards, ground, lotMarks: true }, () => (rolls++, s2()), { quiet: true })
  assert.equal(rolls, draws, 'los mismos dados, dos por candidato')
  let path = 0
  for (let i = 0; i < plan.count; i++) {
    if (!plan.quiet[i]) continue
    const lat = Math.abs(plan.lateral[i])
    const fence = plan.lateral[i] > 0 ? CORRIDOR.fence.right : -CORRIDOR.fence.left
    const behind = lat - fence - STREET_QUIET.pathBehindFence
    if (lat >= STREET.lanes[0] - STREET.laneJitter - 1e-4) continue
    path++
    // Pressed to the fence, behind it, a body clear of it.
    assert.ok(Math.abs(behind) <= STREET.laneJitter * STREET_QUIET.pathJitter + 1e-4, `${lat} tras la valla de ${fence}`)
    assert.ok(lat - STREET.bodyR > fence + 0.13, 'el cuerpo no toca la valla')
    // Only where the fence stands.
    let d = plan.t[i] - t0
    d -= Math.floor(d)
    assert.ok(d * L <= (((t1 - t0) % 1) + 1) % 1 * L + 20, 'sin valla no hay camino')
    // The path's spot and its four neighbours are walked ground (never a field's edge).
    assert.ok(groundWalkable(ground(plan.x[i], plan.z[i], plan.t[i], plan.lateral[i])))
  }
  assert.ok(path > 8, `${path} plazas en el camino de Takayama`)
  // The published grid (one box per triangle) closes much of that path where the line runs on the diagonal.
  const coarse = new ObstacleGrid(fences, () => true, () => true)
  const s3 = worldStream('street-life')
  const plan2 = planStreetSpots(track, { blocked: (x, z, y, r) => coarse.blocked(x, z, y, r), crossings: PARCEL_CROSSINGS, boards, ground, lotMarks: true }, s3, { quiet: true })
  let path2 = 0
  for (let i = 0; i < plan2.count; i++) if (plan2.quiet[i] && Math.abs(plan2.lateral[i]) < STREET.lanes[0] - STREET.laneJitter) path2++
  assert.ok(path2 < path, `${path2} con la caja frente a ${path} con el triángulo`)
})

test('zonas tranquilas (GFX.npcLife): solo el camino junto a la valla, y todas las reglas de dónde no se puede estar', () => {
  const zones = new Set<string>()
  let quiet = 0
  for (let i = 0; i < spots.count; i++) {
    const z = zoneOfT(markers, spots.t[i])
    assert.equal(spots.quiet[i], quietStreetZone(z) ? 1 : 0)
    if (!spots.quiet[i]) continue
    quiet++
    zones.add(STATIONS[z].id)
    // The first three lanes (7.9 / 9.5 / 11.3) and their jitter: the path, never the fields beyond.
    assert.ok(Math.abs(spots.lateral[i]) <= STREET.lanes[STREET_QUIET.lanes - 1] + STREET.laneJitter + 1e-4, `${STATIONS[z].id} a ${spots.lateral[i]}`)
  }
  assert.ok(quiet > 300, `${quiet} plazas en las zonas tranquilas`)
  for (const id of ['takayama', 'karuizawa', 'shirakawa-go', 'nara', 'kiyomizu', 'uji', 'yoshino']) assert.ok(zones.has(id), id)
  // The authored edges are streets already, not paths.
  assert.ok(!zones.has('nishiki') && !zones.has('susukino'))
  for (let b = 0; b < spots.buckets; b++) assert.equal(spots.bucketQuiet[b], quietStreetZone(zoneOfT(markers, (b + 0.5) / spots.buckets)) ? 1 : 0)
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

// ————————————————————————————————————————————————————————————————
// The veil WITH the grid (StreetSpots.veil, kidLo/kidHi). The game's world
// answers `blocked` through an ObstacleGrid, and the plan then asks it one box
// at a time (lowAcrossBoth); a world of walls answered by columns (the other
// tests') never reaches that path, so none of its guards was held by a test.
// ————————————————————————————————————————————————————————————————

test('rejilla: lowAcross es UNA caja baja a esa altura — por su planta, no por su caja; ni lo que llega a `under`; y la cintura solo si la caja baja hasta los pies', () => {
  // A low wall 20 u long on the diagonal: its box is 14 u square, the wall a hand thick.
  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 20))
  wall.position.set(0, 0.45, 0)
  wall.rotation.y = Math.PI / 4
  const g = new ObstacleGrid([wall], () => true)
  const r = 0.3
  assert.ok(g.lowAcross(0, 0, 0.5, r, 2), 'sobre el muro')
  // 3 u square off it, well inside its box: nothing there (revision: a diagonal low wall's box veiled whole lanes).
  assert.ok(!g.lowAcross(3 * Math.SQRT1_2, -3 * Math.SQRT1_2, 0.5, r, 2), 'dentro de su caja, lejos del muro')
  // Its top (0.9) at or over `under` (the cap's line, or veilTall over the ground): not low — it hides the cap too.
  // (The boxes are Float32: 0.85, not the top itself.)
  assert.ok(!g.lowAcross(0, 0, 0.5, r, 0.85) && !g.lowAcross(0, 0, 0.5, r, 0.6), 'lo que llega a `under` no es bajo')
  assert.ok(g.lowAcross(0, 0, 0.5, r, 0.95))
  // Over its height: nothing.
  assert.ok(!g.lowAcross(0, 0, 1.2, r, 2))
  // A rail (a plate from 0.6 to 0.9, nothing under it): it crosses the waist's line (0.75) and not the feet's (0.3) —
  // bit 1 only for a box that reaches down to the feet's line too (what crosses the waist and not the feet leaves
  // the body under it in view); bit 2 for the feet's line itself.
  const rail = new THREE.Mesh(new THREE.PlaneGeometry(20, 0.3))
  rail.position.set(0, 0.75, 0)
  const gr = new ObstacleGrid([rail], () => true)
  assert.equal(gr.lowAcrossBoth(0, 0, 0.75, 0.3, r, 2), 0, 'un raíl no esconde un cuerpo')
  assert.equal(gr.lowAcrossBoth(0, 0, 0.8, 0.7, r, 2), 3, 'si cruza también la línea de los pies, sí')
  assert.equal(gr.lowAcrossBoth(0, 0, 0.3, 0.7, r, 2), 2)
})

test('rejilla: empates exactos — una caja cuyo techo ES la línea la cruza (lowAcrossBoth, capAcross)', () => {
  // A block 0.75 tall (Float32-exact: its top is the line, to the bit). The binary searches look for the first top
  // that reaches the line (`top < line` skips); one that skipped `top <= line` lost every box exactly at it.
  const block = new THREE.Mesh(new THREE.BoxGeometry(1, 0.75, 1))
  block.position.set(0, 0.375, 0)
  const g = new ObstacleGrid([block], () => true)
  const r = 0.3
  assert.equal(g.lowAcrossBoth(0, 0, 0.75, 0.75, r, 2), 3, 'la línea en el techo de la caja')
  assert.ok(g.lowAcross(0, 0, 0.75, r, 2))
  assert.equal(g.lowAcrossBoth(0, 0, 0.75, 0.3, r, 2), 3, 'la cintura en el techo, los pies dentro')
  assert.ok(g.capAcross(0, 0, 0.75, 0.3, r), 'la gorra en el techo de la caja')
  assert.ok(!g.capAcross(0, 0, 0.7500001, 0.3, r), 'por encima, nada')
})

test('rejilla: preguntada fuera del plan (los 袖看板 con ?street=off) no queda retenida en ObstacleGrid.asked', () => {
  // Game builds the grid for the 袖看板 as well, and under ?street=off nothing plans the street afterwards: a static
  // set by every `blocked` kept ~15 MiB of boxes for the whole session (panel, Marco Ferretti). Only the plan's own
  // window (ObstacleGrid.listen) leaves the grid there, and the plan empties it.
  const block = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1))
  block.position.set(0, 1, 0)
  const g = new ObstacleGrid([block], () => true)
  ObstacleGrid.asked = null
  assert.ok(g.blocked(0, 0, 0, 0.3, true, 1.6), 'el muro aparta el cartel')
  assert.ok(g.blocked(0, 0, 0, 0.3))
  assert.equal(ObstacleGrid.asked, null, 'nadie más que el plan deja la rejilla en el estático')
  // …and inside the plan's window it is found (the veil asks it one box at a time).
  ObstacleGrid.listen = true
  try {
    g.blocked(5, 5, 0, 0.3)
  } finally {
    ObstacleGrid.listen = false
  }
  assert.equal(ObstacleGrid.asked, g)
  ObstacleGrid.asked = null
})

test('rejilla: el velo del plan con la rejilla — un muro bajo vela lo que hay pegado detrás; unos postes, un raíl o lo que esconde también la gorra, no', () => {
  const st = STATIONS.findIndex((s) => s.id === 'nagoya')
  type Plan = ReturnType<typeof planStreetSpots>
  // Spots on side +1 well inside the stretch [40, 400] u past Nagoya, on a file's walkway, `lo` < lateral < `hi`.
  const lanes = (plan: Plan, lo: number, hi: number) => {
    const out: number[] = []
    for (let i = 0; i < plan.count; i++) {
      const d = ((((plan.t[i] - markers[st]) % 1) + 1) % 1) * L
      if (d < 120 || d > 398 || plan.side[i] !== 1 || plan.run[i] < 0 || plan.runLength[plan.run[i]] < fileRunMin(SCHOOL.fileMin)) continue
      if (plan.lateral[i] > lo && plan.lateral[i] < hi) out.push(i)
    }
    return out
  }
  const plan = (pieces: VeilPiece[]) => {
    const { world } = veilWorld(track, 'nagoya', pieces, { crossings: PARCEL_CROSSINGS, ground, lotMarks: true })
    return planStreetSpots(track, world, worldStream('street-life'), { quiet: true, sight: true })
  }
  const veiled = (p: Plan, ids: number[]) => ids.filter((i) => p.veil![i]).length
  // A low wall (0.9) at lateral 10.6: right behind it (11–13) only the cap would show over it — veiled, every spot;
  // far behind (from 15) the waist clears it.
  const low = plan([{ from: 40, to: 400, lat: 10.6, bottom: 0, top: 0.9, kind: 'wall' }])
  // The plan lets go of the grid it found behind `blocked`: the static kept it (~15 MiB on the canonical load, in a
  // production build nothing else holds it), the bikes' and lots' last `blocked` setting it again after the veil.
  assert.equal(ObstacleGrid.asked, null, 'el plan no deja la rejilla en ObstacleGrid.asked')
  const nearLow = lanes(low, 11, 13)
  assert.ok(nearLow.length > 30, `${nearLow.length} plazas pegadas al muro bajo`)
  assert.equal(veiled(low, nearLow), nearLow.length, 'tras el muro bajo solo asomaría la gorra')
  assert.equal(veiled(low, lanes(low, 15, 99)), 0, 'lejos del muro la cintura lo libra')
  // …and the children keep off them: their stretch (kidLo…kidHi) holds no veiled spot.
  for (const i of nearLow) {
    const r = low.run[i]
    const at = i - low.runStart[r]
    assert.ok(at < low.kidLo![r] || at > low.kidHi![r], `plaza velada ${at} dentro del tramo ${low.kidLo![r]}…${low.kidHi![r]}`)
  }
  // Posts of that height every 10 u: a line passes one in a probe, never veilRun in a row — nothing veiled.
  const posts = plan([{ from: 40, to: 400, lat: 10.6, bottom: 0, top: 0.9, kind: 'post', every: 10 }])
  const nearPosts = lanes(posts, 11, 13)
  assert.ok(nearPosts.length > 30)
  assert.equal(veiled(posts, nearPosts), 0, 'unos postes no esconden a nadie')
  // A rail (a plate 0.7–0.95 with nothing under it): it crosses the waist's line and not the feet's — the body under
  // it shows: nothing veiled right behind it.
  const rail = plan([{ from: 40, to: 400, lat: 10.6, bottom: 0.7, top: 0.95, kind: 'plate' }])
  const nearRail = lanes(rail, 11, 13)
  assert.ok(nearRail.length > 30)
  assert.equal(veiled(rail, nearRail), 0, 'un raíl no esconde un cuerpo')
  // The low wall at 10.0 with a tall one (4 u) at 8.6 between it and the line: every line over the low wall to the cap
  // crosses the tall one too, down to the feet — the child is hidden whole, which is allowed: nothing veiled.
  const hidden = plan([
    { from: 40, to: 400, lat: 10.0, bottom: 0, top: 0.9, kind: 'wall' },
    { from: 40, to: 400, lat: 8.6, bottom: 0, top: 4, kind: 'wall' },
  ])
  const nearHidden = lanes(hidden, 11, 13)
  assert.ok(nearHidden.length > 30)
  assert.equal(veiled(hidden, nearHidden), 0, 'escondido entero: no es velo')
  // The same tall thing as a hoarding (from 1.1 up, nothing under it): it crosses the cap's line but not the feet's —
  // the child shows under it, over the low wall's top: veiled again.
  const hoarding = plan([
    { from: 40, to: 400, lat: 10.0, bottom: 0, top: 0.9, kind: 'wall' },
    { from: 40, to: 400, lat: 8.6, bottom: 1.1, top: 4, kind: 'plate' },
  ])
  const nearHoarding = lanes(hoarding, 11, 13)
  assert.ok(nearHoarding.length > 30)
  assert.equal(veiled(hoarding, nearHoarding), nearHoarding.length, 'una valla alta que no llega al suelo no esconde entero')
})

test('velo: «run sondas seguidas» preguntando una de cada run da lo mismo que recorrerlas todas — también el tramo justo que empieza tras una sonda preguntada', () => {
  // The plan's veil asks every veilRun-th probe of a line and, round one that answers, its neighbours (probesInARow).
  // Against the plain scan of every probe, over every string of answers up to 14 probes long and random longer ones,
  // for the bit of the waist (1), of the feet (2) and runs of 1 to 4. The review's mutant (no right-hand scan) relaxed
  // the real plan's veil — 1096 → 1030 veiled spots, 75 walkways — and no test failed.
  const plain = (bits: readonly number[], run: number, bit: number) => {
    let c = 0
    for (const b of bits) {
      c = b & bit ? c + 1 : 0
      if (c >= run) return true
    }
    return false
  }
  let asked = 0
  let total = 0
  const check = (bits: readonly number[], run: number, bit: number) => {
    const seen = new Set<number>()
    const got = probesInARow(bits.length, run, bit, (k) => {
      assert.ok(k >= 0 && k < bits.length, `sonda ${k} fuera de la línea de ${bits.length}`)
      seen.add(k)
      return bits[k]
    })
    assert.equal(got, plain(bits, run, bit), `run ${run}, bit ${bit}, respuestas ${bits.join('')}`)
    asked += seen.size
    total += bits.length
  }
  // Exhaustive: every line of 0..14 probes whose probes answer `bit` or nothing.
  for (const run of [1, 2, 3, 4]) {
    for (const bit of [1, 2]) {
      for (let n = 0; n <= 14; n++) {
        for (let v = 0; v < 1 << n; v++) {
          const bits: number[] = []
          for (let k = 0; k < n; k++) bits.push((v >> k) & 1 ? bit : 0)
          check(bits, run, bit)
        }
      }
    }
  }
  // The very case: with veilRun = 2 the probes asked are 1, 3, 5…; a stretch of exactly two that starts on an asked
  // probe (1–2, 3–4…) has its second probe to the RIGHT of the asked one.
  assert.equal(SCHOOL.veilRun, 2)
  assert.equal(probesInARow(6, 2, 1, (k) => (k === 3 || k === 4 ? 1 : 0)), true, 'tramo 3–4: lo encuentra la vuelta a la derecha')
  assert.equal(probesInARow(6, 2, 1, (k) => (k === 2 || k === 3 ? 1 : 0)), true, 'tramo 2–3: lo encuentra la vuelta a la izquierda')
  assert.equal(probesInARow(6, 2, 1, (k) => (k === 3 ? 1 : 0)), false, 'una sonda sola no es un tramo (un poste, un raíl)')
  assert.equal(probesInARow(6, 2, 2, (k) => (k === 3 || k === 4 ? 1 : 0)), false, 'el bit de la cintura no vale por el de los pies')
  // Mixed answers (0..3: waist, feet, both) on long lines, seeded.
  const rng = mulberry(0x51a7e)
  for (let i = 0; i < 4000; i++) {
    const n = 15 + Math.floor(rng() * 120)
    const dense = rng()
    const bits: number[] = []
    for (let k = 0; k < n; k++) bits.push(rng() < dense ? 1 + Math.floor(rng() * 3) : 0)
    for (const run of [2, 3]) for (const bit of [1, 2]) check(bits, run, bit)
  }
  // And it is an optimisation: over all those lines it asked well under every probe.
  assert.ok(asked < total * 0.85, `preguntó ${asked} de ${total} sondas`)
})

// ——— The plan's and the grid's caches answer what was computed without them (rc/npc-plan-coste) ————————————
// test/support/streetPlanReference.ts is the plan and the grid as 2413d75 computed them. Each cache or prefilter added
// for the load's cost — the grid's boxes stored once, the low cells' order and its release, capAcross, the crossings
// and boards per step, the platforms per spot, the eyes per step, the bicycles by cells, the typed sort of the link
// candidates, the mineral by bins, roofLike — breaks one of these when it lies.

test('coste del plan: con sus cachés el plan es el de 2413d75, campo a campo (rejilla, carteles, pasos a nivel, suelo, bicis, velo, enlaces)', () => {
  // Pieces round three stations: low walls, posts, rails and a hoarding for the veil; walls a body cannot pass for
  // 'solid' and the fronts. The same meshes for both grids.
  const meshes = [
    ...veilMeshes(track, 'nagoya', [
      { from: 40, to: 400, lat: 10.6, bottom: 0, top: 0.9, kind: 'wall' },
      { from: 40, to: 400, lat: 12.4, bottom: 0, top: 0.9, kind: 'post', every: 10 },
      { from: 60, to: 300, lat: 8.6, bottom: 1.1, top: 4, kind: 'plate' },
      { from: 300, to: 420, lat: 14.2, bottom: 0, top: 2.6, kind: 'wall' },
    ]),
    ...veilMeshes(track, 'tokyo', [
      { from: 40, to: 260, lat: 9.0, bottom: 0, top: 0.7, kind: 'wall' },
      { from: 100, to: 200, lat: 11.0, bottom: 0.7, top: 0.95, kind: 'plate' },
      { from: 200, to: 380, lat: 13.0, bottom: 0, top: 3, kind: 'wall' },
    ]),
    ...veilMeshes(track, 'kamakura', [{ from: 40, to: 300, lat: 9.8, bottom: 0, top: 0.8, kind: 'wall' }]),
  ]
  const now = new ObstacleGrid(meshes, () => true)
  const ref = new ObstacleGridRef(meshes, () => true)
  const groundNow = streetGroundSampler(track, mineralOf, FLAGS)!
  const groundRef = streetGroundSamplerRef(track, mineralOf, FLAGS)!
  // Besides the ring's own: crossings and boards OFF the line (out to past the lanes), where only
  // the per-step lists' bound decides whether refusal asks them — the ring's crossings sit on the line.
  const q = mulberry(0x5eed)
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const pieced = ['nagoya', 'tokyo', 'kamakura'].map((id) => markers[STATIONS.findIndex((s) => s.id === id)])
  const offLine = (lat: number) => {
    let t = q()
    // (Away from the stretches with the veil's pieces: a crossing there would refuse the spots the veil is asked of.)
    while (pieced.some((m) => Math.abs(((((t - m) % 1) + 1.5) % 1) - 0.5) * L < 700)) t = q()
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    const l = Math.hypot(tg.x, tg.z)
    const side = q() < 0.5 ? 1 : -1
    return [p.x - (tg.z / l) * side * lat, p.z + (tg.x / l) * side * lat] as const
  }
  const crossings: [number, number][] = [...PARCEL_CROSSINGS.map((c) => [c[0], c[1]] as [number, number])]
  for (let i = 0; i < 8; i++) crossings.push([...offLine(STREET.crossingClear + 2 + q() * 30)])
  // (Boards look roughly along the line, as Scenery's do, a quarter turn at most either way: one looking across the
  // ring would sweep its sightline over whole districts.)
  const allBoards = [...boards]
  for (let i = 0; i < 16; i++) {
    const [x, y] = offLine(q() * 30)
    const ang = Math.atan2(tg.x, tg.z) + (q() - 0.5) * Math.PI * 0.5
    allBoards.push({ x, y, z: Math.sin(ang), w: Math.cos(ang) })
  }
  for (const opts of [{ quiet: true, sight: true }, { quiet: false, sight: false }]) {
    const a = planStreetSpots(track, { blocked: (x, z, y, r) => now.blocked(x, z, y, r), crossings, boards: allBoards, ground: groundNow, lotMarks: true }, worldStream('street-life'), opts)
    const b = planStreetSpotsRef(track, { blocked: (x, z, y, r) => ref.blocked(x, z, y, r), crossings, boards: allBoards, ground: groundRef, lotMarks: true }, worldStream('street-life'), opts)
    assert.deepStrictEqual(Object.keys(a).sort(), Object.keys(b).sort())
    for (const k of Object.keys(b) as (keyof typeof b)[]) assert.deepStrictEqual(a[k], b[k], `campo ${String(k)} (${JSON.stringify(opts)})`)
    if (opts.sight) {
      // The world asked is not a trivial one: veiled spots, refusals of every kind, bicycles, links.
      assert.ok(a.veil!.some((v) => v), 'velo')
      assert.ok(a.sight.some((v) => v), 'vista')
      assert.ok(a.linkRun!.some((v) => v >= 0), 'enlaces')
      for (const k of ['crossing', 'board', 'solid', 'surface', 'lot'] as const) assert.ok(a.refused[k] > 0, `rechazos ${k}`)
      assert.ok(a.bikes.length > 0)
    }
  }
})

test('coste del plan: la rejilla guardada una vez por caja contesta lo mismo que la de 2413d75 (blocked, lowAcross, lowAcrossBoth, capAcross, sightBlocked, y tras soltar su orden)', () => {
  // A scene with every kind of box: a house (walls, and a top face whose box reaches the ground), a low wall on a
  // diagonal, a rail and a long low wall whose triangles are kept (STREET_FINE_GROUPS where the mask's `fine` asks:
  // kinds ±(2 + i), soft and hard), an instanced pool of posts; soft and hard.
  const meshes: THREE.Mesh[] = []
  const add = (m: THREE.Mesh, x: number, y: number, z: number, ry: number, group?: string) => {
    m.position.set(x, y, z)
    m.rotation.y = ry
    if (group) m.userData.semanticGroup = group
    meshes.push(m)
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(6, 5, 8)), 10, 2.5, 4, 0.3)
  add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 20)), -6, 0.45, 0, Math.PI / 4)
  add(new THREE.Mesh(new THREE.PlaneGeometry(24, 0.3)), 0, 0.75, -9, 0.6, 'veg-corridor')
  add(new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 0.4)), 4, 0.6, 12, -0.4, 'hill-walls')
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.4, 0.2), undefined, 60)
  const m4 = new THREE.Matrix4()
  const rnd = mulberry(0xc0de)
  for (let i = 0; i < posts.count; i++) posts.setMatrixAt(i, m4.makeRotationY(rnd() * 3).setPosition(rnd() * 40 - 20, 0.7, rnd() * 40 - 20))
  posts.userData.semanticGroup = 'hill-walls'
  meshes.push(posts)
  const soft = new Set<THREE.Mesh>([meshes[2], posts])
  const mask = Object.assign((x: number) => x > -30 && x < 30, { fine: (_x: number, z: number) => z < 8 })
  const now = new ObstacleGrid(meshes, mask, (m) => soft.has(m))
  const ref = new ObstacleGridRef(meshes, mask, (m) => soft.has(m))
  assert.equal(now.boxCount, ref.boxCount)
  const q = mulberry(0x9a1d)
  let hits = 0
  for (let n = 0; n < 6000; n++) {
    const x = q() * 50 - 25
    const z = q() * 50 - 25
    const y = q() * 4 - 1
    const r = [0.05, 0.3, 0.45, 1.2][Math.floor(q() * 4)]
    const hard = q() < 0.3
    const from = q() < 0.3 ? 1.6 : 0.15
    const b = now.blocked(x, z, y, r, hard, from)
    assert.equal(b, ref.blocked(x, z, y, r, hard, from), `blocked ${x} ${z} ${y} ${r}`)
    const under = q() < 0.2 ? Infinity : y + q() * 3
    const ya = y + q()
    const yb = y - q() * 0.5
    const both = now.lowAcrossBoth(x, z, ya, yb, r, under)
    assert.equal(both, ref.lowAcrossBoth(x, z, ya, yb, r, under), `lowAcrossBoth ${x} ${z}`)
    assert.equal(now.lowAcross(x, z, y, r, under), ref.lowAcross(x, z, y, r, under))
    assert.equal(now.capAcross(x, z, ya, yb, r), (ref.lowAcrossBoth(x, z, ya, yb, r, Infinity) & 1) === 1, `capAcross ${x} ${z}`)
    const x2 = x + q() * 30 - 15
    const z2 = z + q() * 30 - 15
    const y2 = y + q() * 2
    const skip = q() * 9
    assert.equal(now.sightBlocked(x, y + 3, z, x2, y2, z2, skip), ref.sightBlocked(x, y + 3, z, x2, y2, z2, skip))
    if (b || both) hits++
    // Let go of the low order now and then: made again, the same.
    if (n % 1500 === 1499) now.releaseLow()
  }
  assert.ok(hits > 600, `${hits} respuestas positivas`)
})

test('coste del plan: roofLike es la prueba de Math.hypot del techo, también a un pelo del umbral, en lo diminuto y en lo enorme', () => {
  const ref = (nx: number, ny: number, nz: number) => {
    const len = Math.hypot(nx, ny, nz)
    return len > 1e-9 && Math.abs(ny) / len > 0.5
  }
  const q = mulberry(0x7007)
  let near = 0
  for (let i = 0; i < 200000; i++) {
    const scale = 10 ** (q() * 40 - 20)
    let nx = (q() * 2 - 1) * scale
    let nz = (q() * 2 - 1) * scale
    // Half of them on the threshold itself (|ny| = |n| / 2: ny² = (nx² + nz²) / 3), give or take an ulp or two.
    let ny = q() < 0.5 ? Math.sqrt((nx * nx + nz * nz) / 3) * (1 + (q() * 2 - 1) * 4e-16) : (q() * 2 - 1) * scale
    if (q() < 0.5) ny = -ny
    if (q() < 0.01) nx = nz = 0
    const want = ref(nx, ny, nz)
    // How many of them the squares could not tell apart from the threshold (the fallback's work).
    const s2 = nx * nx + ny * ny + nz * nz
    if (Math.abs(4 * ny * ny - s2) <= s2 * 1e-12) near++
    assert.equal(roofLike(nx, ny, nz), want, `${nx} ${ny} ${nz}`)
  }
  for (const [nx, ny, nz] of [[0, 0, 0], [1e-200, 1e-200, 0], [1e200, 1e200, 0], [Infinity, 1, 0], [NaN, 1, 0], [1, 1 / Math.sqrt(3), 0], [3, Math.sqrt(3), 0]]) {
    assert.equal(roofLike(nx, ny, nz), ref(nx, ny, nz), `${nx} ${ny} ${nz}`)
  }
  assert.ok(near > 1000, `${near} casos al filo del umbral`)
})

test('coste del plan: boardMayMeet nunca descarta un cartel que vea un cuerpo a menos de `reach` (ni cerca, ni lejos y de lado, ni detrás)', () => {
  const q = mulberry(0xb0a2d)
  let seen = 0
  for (let i = 0; i < 40000; i++) {
    const ang = q() * Math.PI * 2
    const bd = { x: q() * 200 - 100, y: q() * 200 - 100, z: Math.cos(ang), w: Math.sin(ang) }
    // A centre in board coordinates (a along, l across), far and near, and a body within `reach` of it.
    // A body in board coordinates (a along, l across) near and far, then centres round it at up to `reach`, most of
    // them at the very edge (where a bound with no margin fails first).
    const reach = 5 + q() * 20
    const a = q() * 400 - 120
    const l = q() * 80 - 20
    const x = bd.x + bd.z * a + bd.w * l
    const z = bd.y + bd.w * a - bd.z * l
    if (!inBoardSightlineRef([bd], x, z, STREET.bodyR)) continue
    seen++
    for (let j = 0; j < 8; j++) {
      const d = reach * (j < 6 ? 1 - q() * 1e-3 : q())
      const t = q() * Math.PI * 2
      const cx = x + Math.cos(t) * d
      const cz = z + Math.sin(t) * d
      assert.ok(boardMayMeet(bd, cx, cz, STREET.bodyR, reach), `a=${a} l=${l} reach=${reach} d=${d} t=${t}`)
    }
  }
  assert.ok(seen > 2000, `${seen} cuerpos en la línea de un cartel`)
})

