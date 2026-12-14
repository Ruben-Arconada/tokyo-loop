import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { STATIONS } from '../src/data/stations.ts'
import { worldStream } from '../src/game/Rng.ts'
import { PARCEL_CROSSINGS } from '../src/game/terrainArt.ts'
import {
  ASIDE_IN,
  ASIDE_OUT,
  SCHOOL,
  STREET,
  STREET_LIFE,
  STREET_BUSTLE,
  STREET_BUSTLE_STATION,
  STREET_WALK_SPEED,
  quietStreetZone,
  StreetLife,
  emptyStreetCensus,
  excursionHour,
  fileRunMin,
  planStreetSpots,
  schoolHour,
  schoolLate,
  schoolNight,
  streetBustle,
  streetCapacity,
  streetDensity,
  streetDensityLife,
  streetPace,
  type StreetFrame,
  type StreetSink,
} from '../src/game/streetLife.ts'
import { HybridPassengers021 } from '../src/game/HybridPassengers021.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'
import { ART021_STATIONS } from '../src/game/art021Contract.ts'
import * as PUBLISHED from './fixtures/streetLife-5d231f7.ts'
import { veilWorld } from './support/veilWorld.ts'
import { KID_ROWS, L, ambience, drive, ground, makeSink, markers, mulberry, seenAt, sinkOf, spots, stationPlan, track, wallWorld, type KidInner } from './support/npcWorld.ts'
import { ASIDE_EASE_MAX, sweepAside, sweepHome, sweepNoSide, sweepShuttle } from './support/npcSweeps.ts'
import { ART021_BUDGET, enforceHybridArtBudget } from '../src/game/art021Contract.ts'

// ————————————————————————————————————————————————————————————————
// The characters in 2D and alive (Rubén, 2026-12-01): «todos los npc y
// personajes en 2D … se deben mover un poco más … bullicioso en ciudad y
// algo más sosegado en rurales … faltan los niños de las mochilas y gorritos
// amarillos». Three fuses (gfxFlags: npc3d off, npcLife on, schoolKids on).
// What a node test can hold: the street's numbers on the real ring, the
// children's files and hours, and the sources that wire the fuses.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const read = (...p: string[]) => readFileSync(join(here, '..', ...p), 'utf8')
const PASSENGERS = read('src', 'game', 'Passengers.ts')
const GAME = read('src', 'game', 'Game.ts')
const STREET_SRC = read('src', 'game', 'streetLife.ts')



test('vida: la densidad de un pueblo no es la mitad de la del centro, y el paso sigue al barrio', () => {
  assert.equal(streetCapacity(false, false), STREET.maxActive)
  assert.equal(streetCapacity(true, false), 120)
  assert.equal(streetCapacity(false, true), 120)
  assert.ok(STREET_LIFE.maxActive <= 120, 'el techo que firmó el equipo')
  assert.equal(streetDensityLife(1), 1)
  assert.ok(streetDensityLife(0) <= 0.15, `rural ${streetDensityLife(0)}`)
  assert.ok(streetDensityLife(0) < streetDensity(0) / 2, 'menos de la mitad del suelo publicado (0,4)')
  assert.ok(streetDensityLife(0.5) < streetDensity(0.5))
  // Paces: rural all 0.9–1.1; urban a mix whose mean is well over 1.4 and nobody over 2.2.
  const mean = (u: number) => {
    let sum = 0
    let max = 0
    let min = 9
    const n = 200
    for (let a = 0; a < n; a++)
      for (let b = 0; b < 20; b++) {
        const v = streetPace(u, (a + 0.5) / n, (b + 0.5) / 20)
        sum += v
        max = Math.max(max, v)
        min = Math.min(min, v)
      }
    return { mean: sum / (n * 20), max, min }
  }
  const rural = mean(0)
  const urban = mean(1)
  assert.ok(rural.min >= 0.9 && rural.max <= 1.1, JSON.stringify(rural))
  assert.ok(urban.mean >= 1.5 && urban.max <= 2.2, JSON.stringify(urban))
  assert.ok(urban.min >= 1.1)
})

test('vida: bulliciosa en ciudad, sosegada en lo rural — el doble de gente andando a la vista y más deprisa (cabina a 30 km/h, llegando a la estación)', () => {
  const measure = (station: string, urbanity: number, from: number, bustle?: number) => {
    const life = new StreetLife(spots, makeSink(120), mulberry(21), { life: true, kids: false })
    const c = emptyStreetCensus()
    let walking = 0
    let speed = 0
    let frames = 0
    drive(life, 900, 30, station, (f, _n, _w, k) => {
      if (k < 60) return
      life.census(f, c)
      walking += c.walking
      speed += c.speedSum
      frames++
    }, 13, urbanity, from, bustle)
    return { walking: walking / frames, speed: speed / Math.max(1, walking) }
  }
  // Both on the approach to the station: a city street, and a village's path (Takayama, a quiet zone).
  const city = measure('nagoya', 1, -330)
  const town = measure('takayama', 0, -130, STREET_BUSTLE.shitamachi)
  assert.ok(city.walking >= 2 * town.walking, `ciudad ${city.walking.toFixed(1)} frente a ${town.walking.toFixed(1)} andando a la vista`)
  assert.ok(city.speed >= 1.4, `ciudad ${city.speed.toFixed(2)} u/s`)
  assert.ok(town.speed <= 1.15, `pueblo ${town.speed.toFixed(2)} u/s`)
  assert.ok(town.walking > 0, 'sosegado no es vacío')
  // 東京 is business: the ambience's urbanity 0.5 (the bay's), its street a city's by the district's bustle.
  const tokyo = measure('tokyo', 0.5, -330, STREET_BUSTLE.business)
  assert.ok(tokyo.speed >= 1.4 && tokyo.walking >= 2 * town.walking, JSON.stringify(tokyo))
  assert.ok(STREET_BUSTLE.downtown === 1 && STREET_BUSTLE.green === 0 && STREET_BUSTLE.bay < STREET_BUSTLE.business)
})

test('vida: los pies no patinan — el ciclo avanza por el suelo recorrido, a cualquier paso (adultos exactos, niños ±6 %)', () => {
  const life = new StreetLife(spots, makeSink(120), mulberry(5), { life: true, kids: true })
  const sink = sinkOf(life)
  const prev = new Map<number, { x: number; z: number; frame: number }>()
  let checked = 0
  let walkedFrames = 0
  let expected = 0
  const paces = new Set<number>()
  drive(life, 1200, 20, 'yokohama', (_f, _n, w) => {
    for (let i = 0; i < life.cap; i++) {
      const fpu = life.framesPerUnitOf(i)
      // (One waiting for a file of children — kidHold — stands in a look, swaying: it is not walking.)
      // (Nor one kept where it was — its walkway's end, a file waiting for a grown-up: it stands in the shader's sway.)
      if (life.kindOf(i) !== 'walk' || life.pausedOf(i) || life.waitingOf(i) || fpu === 0 || sink.data[(sink.base + i) * 3 + 1] === 0) {
        prev.delete(i)
        continue
      }
      const scale = sink.misc[(sink.base + i) * 2]
      const stride = STREET_LIFE.framesPerUnit / (fpu * scale)
      assert.ok(Math.abs(stride - 1) <= (life.isKid(i) ? SCHOOL.strideJitter + 1e-6 : 1e-6), `zancada ${stride.toFixed(3)}`)
      const p = life.positionOf(i)
      const frame = life.frameOf(i)
      assert.ok(frame >= 2 && frame <= 5)
      assert.equal(sink.data[(sink.base + i) * 3 + 1], 3, 'un caminante con vida es MODE_POSE: su fotograma lo pone la CPU')
      assert.equal(sink.data[(sink.base + i) * 3 + 2], frame)
      const q = prev.get(i)
      if (q && !w.reseeded && w.appeared === 0 && w.left === 0) {
        walkedFrames += (frame - q.frame + 4) % 4
        expected += Math.hypot(p.x - q.x, p.z - q.z) * fpu
        checked++
      }
      paces.add(Math.round(life.worldSpeedOf(i) * 10))
      prev.set(i, { x: p.x, z: p.z, frame })
    }
  }, 7.5)
  assert.ok(checked > 5000, `${checked} pasos`)
  // Frames shown against frames the ground asked for: the floor of a running sum, so within a frame per walker life.
  assert.ok(Math.abs(walkedFrames / expected - 1) < 0.05, `${walkedFrames} fotogramas frente a ${expected.toFixed(0)}`)
  assert.ok(paces.size >= 6, `ritmos distintos: ${[...paces].sort().join(',')}`)
})

test('vida: con niños y con vida nadie aparece ni se va a la vista (de día), escrituras ≤ 120, 0 asignaciones', () => {
  for (const station of ['nagoya', 'kamakura', 'susukino']) {
    const life = new StreetLife(spots, makeSink(120), mulberry(9), { life: true, kids: true })
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
    let violations = 0
    let maxWrites = 0
    let kids = 0
    drive(life, 1500, 40, station, (f, next, w) => {
      maxWrites = Math.max(maxWrites, w.vec3Writes)
      assert.ok(life.activeCount <= 120)
      kids = Math.max(kids, life.kidCount)
      if (w.reseeded) return
      for (let e = 0; e < life.eventCount; e++) {
        for (const fr of [f, next]) {
          sphere.center.set(life.events[e * 3], life.events[e * 3 + 1] + 0.9, life.events[e * 3 + 2])
          if (sphere.center.distanceTo(fr.eye) < STREET.lodDistance && fr.frustum!.intersectsSphere(sphere)) violations++
        }
      }
    }, 7.8)
    assert.equal(violations, 0, `${station}: ${violations} altas o bajas a la vista`)
    assert.ok(maxWrites <= 120, `${station}: ${maxWrites}`)
    assert.ok(kids >= SCHOOL.fileMin, `${station}: a las 7:48 hay colegiales (${kids})`)
  }
  // The per-frame path (everything after update, the children's files and the company included) builds nothing.
  const cls = STREET_SRC.slice(STREET_SRC.indexOf('export class StreetLife'))
  const body = cls.slice(cls.indexOf('  update(f: StreetFrame)'))
  assert.ok(body.includes('private kidFile(') && body.includes('private company(') && body.includes('private idle('))
  assert.ok(!/\bnew\s/.test(body))
  assert.ok(!/=\s*\[|\(\s*\[|=>\s*\{|\bfunction\b|\.map\(|\.filter\(|\.slice\(|\{\s*\.\.\./.test(body))
})

test('colegiales: en fila de 3 a 6, todos en el mismo sentido, a su paso, ~1,1 u entre uno y otro, bastante más bajos', () => {
  const life = new StreetLife(spots, makeSink(120), mulberry(17), { life: true, kids: true })
  const sink = sinkOf(life)
  const files = new Map<number, number[]>()
  let observed = 0
  let inStep = 0
  let pairs = 0
  let kidScale = 0
  let kidN = 0
  let adultScale = 0
  let adultN = 0
  drive(life, 1200, 20, 'kamakura', () => {
    files.clear()
    for (let i = 0; i < life.cap; i++) {
      const kind = life.kindOf(i)
      if (kind && kind !== 'bike' && !life.isKid(i)) {
        adultScale += sink.misc[(sink.base + i) * 2]
        adultN++
      }
      if (!life.isKid(i)) continue
      kidScale += sink.misc[(sink.base + i) * 2]
      kidN++
      const g = life.groupOf(i)
      if (!files.has(g)) files.set(g, [])
      files.get(g)!.push(i)
      // A child is a child: its row, its scale.
      assert.ok(KID_ROWS.includes(sink.data[(sink.base + i) * 3]))
      const scale = sink.misc[(sink.base + i) * 2]
      assert.ok(scale >= SCHOOL.scaleMin - 1e-6 && scale <= SCHOOL.scaleMax + 1e-6)
    }
    for (const members of files.values()) {
      observed++
      assert.ok(members.length <= SCHOOL.fileMax)
      const way = life.wayOf(members[0])
      for (const i of members) assert.equal(life.wayOf(i), way, 'todos en el mismo sentido')
      // Consecutive along the walkway: the gap (on a bend a little less in a straight line).
      const sorted = members.map((i) => life.positionOf(i))
      for (let a = 0; a < sorted.length; a++) {
        let nearest = Infinity
        for (let b = 0; b < sorted.length; b++) if (a !== b) nearest = Math.min(nearest, Math.hypot(sorted[a].x - sorted[b].x, sorted[a].z - sorted[b].z))
        if (sorted.length > 1) assert.ok(nearest > 0.8 && nearest < 1.4, `hueco ${nearest.toFixed(2)}`)
      }
      for (let a = 0; a + 1 < members.length; a++) {
        pairs++
        if (life.frameOf(members[a]) === life.frameOf(members[a + 1])) inStep++
      }
    }
  }, 7.9, 0.5)
  assert.ok(observed > 100, `${observed} filas observadas`)
  // Strides differ a little: two children of a file share a frame about as often as chance, not always.
  assert.ok(inStep / pairs < 0.45, `${inStep} de ${pairs} parejas al paso`)
  // ≈ 0.72 of an adult: «bastante más bajos» — measured on the sprites written, children against the adults about them.
  const ratio = kidScale / kidN / (adultScale / adultN)
  assert.ok(kidN > 1000 && adultN > 1000 && ratio > 0.66 && ratio < 0.78, `niño/adulto ${ratio.toFixed(3)}`)
})

test('colegiales: a la hora de clase (6:45–9:15, 14:00–17:15); entre medias una excursión en parte de las zonas, con su maestro delante; de noche ninguno', () => {
  // The windows a player meets (the day is 480 s, a session starts at 7:30): 115 s of every 480 instead of 70.
  assert.ok(schoolHour(6.8) && schoolHour(7.5) && schoolHour(9.2) && schoolHour(14) && schoolHour(17.2))
  assert.ok(!schoolHour(6.7) && !schoolHour(9.3) && !schoolHour(12) && !schoolHour(17.3) && !schoolHour(21.5))
  assert.ok(schoolNight(19) && schoolNight(23) && schoolNight(3) && schoolNight(6.4) && !schoolNight(6.6) && !schoolNight(18.9))
  assert.ok(schoolLate(SCHOOL.leaveBy) && schoolLate(23) && schoolLate(3) && !schoolLate(SCHOOL.leaveBy - 0.1) && !schoolLate(6.6))
  // The outing: only between the windows, and never in every zone at once nor in none.
  const N = STATIONS.length
  for (let h = 9.5; h < 14; h += 0.5) {
    let n = 0
    for (let z = 0; z < N; z++) if (excursionHour(z, h)) n++
    assert.ok(n > 0 && n < N, `${h}: ${n} zonas de ${N}`)
  }
  for (const h of [7, 8.9, 15, 18, 21.5, 3]) for (let z = 0; z < N; z++) assert.equal(excursionHour(z, h), false)
  const kidsAt = (hour: number | ((k: number) => number), seed: number, frames = 600, station = 'yokohama') => {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const counts: number[] = []
    drive(life, frames, 30, station, () => counts.push(life.kidCount), hour)
    return counts
  }
  const yz = STATIONS.findIndex((st) => st.id === 'yokohama')
  const quietHour = [10, 11, 12, 13].find((h) => !excursionHour(yz, h))!
  const outingHour = [10, 11, 12, 13].find((h) => excursionHour(yz, h))!
  for (let seed = 1; seed <= 6; seed++) {
    assert.equal(Math.max(...kidsAt(21.5, seed)), 0, 'a las 21:30 ningún niño')
    assert.equal(Math.max(...kidsAt(5.5, seed)), 0, 'a las 5:30 ningún niño')
    // Between the windows where the zone has no outing: never more than the stray file a cut may show, none arrives.
    const noon = kidsAt(quietHour, seed)
    assert.ok(Math.max(...noon) <= SCHOOL.fileMax)
    for (let k = 1; k < noon.length; k++) assert.ok(noon[k] <= noon[k - 1], `a las ${quietHour} no llega ningún grupo nuevo`)
  }
  // School time: always some.
  assert.ok(Math.min(...kidsAt(7.5, 3).slice(1)) >= SCHOOL.fileMin)
  // An outing's hour: one class in the reach and nothing else of children (no second class, no morning file left), a
  // grown-up at each end of it (an adult's row and size) so one always leads, the rest children; a teacher never
  // leaves her class behind (the file leaves as one).
  let outings = 0
  let leading = 0
  let turned = 0
  for (let seed = 1; seed <= 6; seed++) {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const sink = sinkOf(life)
    const pos = (life as unknown as { pos: Float32Array }).pos
    const lastWay = new Map<number, number>()
    drive(life, 1800, 30, 'yokohama', () => {
      const files = new Map<number, number[]>()
      for (let i = 0; i < life.cap; i++) {
        if (!life.isKid(i) && !life.isTeacher(i)) continue
        if (!files.has(life.groupOf(i))) files.set(life.groupOf(i), [])
        files.get(life.groupOf(i))!.push(i)
      }
      assert.ok(files.size <= 1, `${files.size} filas de niños a la vez a la hora de la excursión`)
      for (const [g, members] of files) {
        if (!members.some((i) => life.onOuting(i))) continue
        outings++
        const heads = members.filter((i) => life.isTeacher(i))
        assert.equal(heads.length, 2, 'dos maestros por fila, uno en cada extremo')
        for (const t of heads) assert.ok(sink.data[(sink.base + t) * 3] < 8 && sink.misc[(sink.base + t) * 2] >= 0.92, 'el maestro es un adulto')
        assert.ok(members.length >= SCHOOL.excursionMin && members.length <= SCHOOL.excursionMax)
        const way = life.wayOf(members[0])
        if (lastWay.has(g) && lastWay.get(g) !== way) turned++
        lastWay.set(g, way)
        // The one furthest along the file's way is a teacher, and the last one too.
        const along = members.map((i) => pos[i] * way)
        const front = members[along.indexOf(Math.max(...along))]
        const back = members[along.indexOf(Math.min(...along))]
        for (const i of members) if (!life.isTeacher(i)) assert.ok(KID_ROWS.includes(sink.data[(sink.base + i) * 3]))
        assert.ok(life.isTeacher(back), 'un maestro cierra la fila')
        if (life.isTeacher(front)) leading++
      }
    }, outingHour)
  }
  // The morning's last files and the first outing: never two files in the reach (the outing waits for them to go).
  let crossed = 0
  for (let z = 0; z < STATIONS.length; z++) {
    if (!excursionHour(z, 9.5) || quietStreetZone(z)) continue
    for (let seed = 1; seed <= 3; seed++) {
      const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
      drive(life, 900, 10, STATIONS[z].id, () => {
        const groups = new Set<number>()
        let outing = false
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i) && !life.isTeacher(i)) continue
          groups.add(life.groupOf(i))
          outing ||= life.onOuting(i)
        }
        if (outing) crossed++
        assert.ok(!outing || groups.size === 1, `una excursión con ${groups.size} filas en el alcance (${STATIONS[z].id})`)
      }, (k) => 9.1 + k / 60 / 20)
    }
  }
  assert.ok(crossed > 1000, `${crossed} fotogramas de excursión tras la mañana`)
  assert.ok(outings > 1000, `${outings} fotogramas con excursión`)
  assert.ok(turned > 0, 'alguna fila da la vuelta')
  assert.equal(leading, outings, `${leading} de ${outings} con un maestro delante`)
  // Without the fuse (or without the sheet's rows) there are none at any hour.
  const off = new StreetLife(spots, makeSink(120), mulberry(2), { life: true, kids: false })
  drive(off, 300, 30, 'yokohama', () => assert.equal(off.kidCount, 0), 7.5)
  drive(off, 300, 30, 'yokohama', () => assert.equal(off.kidCount, 0), outingHour)
})

test('?npclife=off&kids=off: la calle publicada — 105 plazas, el ciclo del sombreador y la zancada fija', () => {
  const life = new StreetLife(spots, makeSink(120), mulberry(8))
  assert.equal(life.cap, STREET.maxActive)
  const sink = sinkOf(life)
  let walkers = 0
  drive(life, 300, 40, 'nagoya', () => {
    for (let i = 0; i < life.cap; i++) {
      const k = life.kindOf(i)
      if (!k) continue
      const mode = sink.data[(sink.base + i) * 3 + 1]
      if (k === 'walk') {
        walkers++
        assert.equal(mode, 1, 'MODE_WALK: el ciclo del sombreador')
        assert.ok(Math.abs(life.worldSpeedOf(i) / STREET_WALK_SPEED - 1) <= STREET.speedJitter + 1e-6)
      } else if (k === 'stand') assert.equal(mode, 0)
      assert.equal(life.isKid(i), false)
    }
  }, 7.5)
  assert.ok(walkers > 1000)
})

test('todo en 2D: con npc3d apagado las figuras 3D ni se construyen ni se dibujan; encendido, su presupuesto se sigue ejerciendo', () => {
  // The only `new HybridPassengers021` is inside `if (this.npc3d)`, and aModel is a fresh zero buffer otherwise.
  const ctor = PASSENGERS.slice(PASSENGERS.indexOf('    if (this.npc3d) {'))
  assert.ok(ctor.indexOf('new HybridPassengers021(') > 0 && ctor.indexOf('new HybridPassengers021(') < ctor.indexOf('} else {'))
  assert.equal(PASSENGERS.split('new HybridPassengers021(').length, 2)
  assert.match(PASSENGERS, /this\.aModel = new THREE\.InstancedBufferAttribute\(new Float32Array\(capacity\), 1\)/)
  assert.match(PASSENGERS, /this\.npc3d = GFX\.npc3d/)
  assert.match(PASSENGERS, /private hybrid: HybridPassengers021 \| null = null/)
  // Nothing of the hybrid runs without it: update, wet, the report.
  assert.match(PASSENGERS, /const hybrid = this\.hybrid\s*\n\s*if \(!hybrid\) return/)
  assert.match(PASSENGERS, /this\.hybrid\?\.setWet\(wet\)/)
  assert.match(PASSENGERS, /return this\.hybrid \? this\.hybrid\.report : null/)
  // The lens refit does not feed a cut nobody uses.
  assert.match(GAME, /if \(GFX\.npc3d\) setHybridModelFocal\(/)
  assert.equal(GAME.split('setHybridModelFocal(').length, 2, 'una sola llamada')
  // On: the figures are built as in 0.2.1 and their constructor enforces the contract (≤ 6 draws, ≤ 10k tri).
  const HYBRID = read('src', 'game', 'HybridPassengers021.ts')
  assert.match(HYBRID, /enforceHybridArtBudget\(\s*\n\s*this\.report,\s*\n\s*import\.meta\.env\?\.DEV === true,/)
  const scene = new THREE.Scene()
  const N = STATIONS.length
  const total = N * 18 + 10 + N + 120
  const attr = (k: number) => new THREE.InstancedBufferAttribute(new Float32Array(total * k).fill(1), k)
  const frames = STATIONS.map((_, s) => ({ origin: track.pointAt(markers[s]), xAxis: new THREE.Vector3(1, 0, 0), zAxis: new THREE.Vector3(0, 0, 1), side: 1 }))
  const hybrid = new HybridPassengers021(scene, new THREE.PerspectiveCamera(), total, 18, N * 18 + 10, attr(3), attr(3), attr(2), frames)
  assert.ok(hybrid.report.draws <= ART021_BUDGET.hybridDraws && hybrid.report.triangles <= ART021_BUDGET.hybridTriangles)
  assert.equal(enforceHybridArtBudget(hybrid.report, true), true)
  assert.equal(typeof hybrid.drawn, 'number')
})

test('andenes con vida: la coreografía de embarque es la publicada (todos en su sitio y de frente al abrir puertas)', () => {
  // beginAlighting settles the platform (home, MODE_IDLE, its own phase, facing the edge) before anything else moves.
  const begin = PASSENGERS.slice(PASSENGERS.indexOf('  beginAlighting('))
  assert.ok(begin.indexOf('this.settleStation(station)') > 0 && begin.indexOf('this.settleStation(station)') < begin.indexOf('this.boardingStation = station'))
  // releaseQueue still releases exactly the shown places in MODE_IDLE, with the published timings.
  assert.match(PASSENGERS, /if \(this\.aData\.getY\(i\) !== MODE_IDLE\) continue \/\/ not shown → nobody there/)
  assert.match(PASSENGERS, /const delay = clearAt \+ slot\.order \* 0\.62 \+ Math\.random\(\) \* 0\.12/)
  // The platform at a stand is skipped while it boards, and calm from calmUnits out.
  assert.match(PASSENGERS, /if \(s < 0 \|\| s === this\.boardingStation\) continue/)
  assert.match(PASSENGERS, /const calm = ahead && \(stopped \|\| ctx\.distanceToTarget < PLATFORM_LIFE\.calmUnits\)/)
  // Only visibility is written by the counts: life keeps its frames.
  const refresh = PASSENGERS.slice(PASSENGERS.indexOf('  private refreshAmbient()'))
  const body = refresh.slice(0, refresh.indexOf('\n  }\n'))
  assert.match(body, /if \(shown && hidden\) this\.setMode\(i, MODE_IDLE\)/)
  assert.match(body, /else if \(!shown && !hidden\) this\.setMode\(i, MODE_HIDDEN\)/)
  // Nobody steps toward the edge, nor past the attendant (STAFF_STAND.z 34.1), nor off the platform's ends.
  assert.match(PASSENGERS, /zMax: 29\.5,/)
  assert.match(PASSENGERS, /slot\.home\.x \+ side \* Math\.random\(\) \* PLATFORM_LIFE\.stepOut/)
  // The life of a platform is a bounded loop with no allocation.
  for (const name of ['  private updatePlatformLife(', '  private live(', '  private decide(', '  private settleStation(', '  private pose(']) {
    const from = PASSENGERS.indexOf(name)
    assert.ok(from > 0, name)
    const m = PASSENGERS.slice(from, PASSENGERS.indexOf('\n  }\n', from))
    assert.ok(!/\bnew\s/.test(m), `${name}: ningún new`)
    assert.ok(!/=\s*\[|=>\s*\{|\{\s*\.\.\./.test(m), `${name}: ningún array ni closure`)
  }
  // Game hands the clock to the characters.
  assert.match(GAME, /hour: this\.dayNight\.timeOfDay,/)
  assert.match(GAME, /document\.documentElement\.dataset\.npc = JSON\.stringify\(this\.passengers\.report\(passengerCtx, this\.cameraMode === 'cab' \? this\.wsClip : null\)\)/)
})

test('los niños en la hoja: dos filas propias (seis fotogramas cada una), y la hoja de ?kids=off es la publicada', () => {
  assert.match(PASSENGERS, /const BASE_ROWS = 9/)
  assert.match(PASSENGERS, /const KID_ROWS = \[9, 10\] as const/)
  assert.match(PASSENGERS, /return BASE_ROWS \+ \(kids \? KID_ROWS\.length : 0\)/)
  // Every column of a child's row is a child: 2 standing + 4 walking.
  assert.match(PASSENGERS, /if \(col < 2\) drawKidFront\(ctx, k, col, wet\)\s*\n\s*else drawKidSide\(ctx, k, col - 2, wet\)/)
  // The shader divides by the rows it was built with (9 → 0.2.4's program to the byte).
  assert.match(PASSENGERS, /\(\$\{rows - 1\}\.0 - aData\.x \+ uv\.y\) \/ \$\{rows\}\.0/)
})

test('calle con vida: el frente — una plaza con algo sólido entre ella y la vía no es frente, y eso no mueve ninguna plaza ni ningún dado', () => {
  // A wall on the first lane of side +1 over a stretch: the lanes behind it there are not the street's front.
  const wallFrom = markers[STATIONS.findIndex((st) => st.id === 'nagoya')] + 80 / L
  const wallTo = wallFrom + 60 / L
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const walls: { x: number; z: number }[] = []
  for (let t = wallFrom; t < wallTo; t += 0.5 / L) {
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    walls.push({ x: p.x - tg.z * 7.9, z: p.z + tg.x * 7.9 })
  }
  // (Its box first: the plan asks the whole ring, and a call far from the wall answers at once.)
  const bx0 = Math.min(...walls.map((w) => w.x)) - 1
  const bx1 = Math.max(...walls.map((w) => w.x)) + 1
  const bz0 = Math.min(...walls.map((w) => w.z)) - 1
  const bz1 = Math.max(...walls.map((w) => w.z)) + 1
  const blocked = (x: number, z: number, _y: number, r: number) =>
    x > bx0 - r && x < bx1 + r && z > bz0 - r && z < bz1 + r && walls.some((w) => Math.hypot(x - w.x, z - w.z) < r + 0.3)
  const walled = planStreetSpots(track, { blocked, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }, worldStream('street-life'))
  let hidden = 0
  for (let i = 0; i < walled.count; i++) {
    if (walled.front[i]) continue
    hidden++
    // Only behind the wall: side +1, beyond the first lane, inside the walled stretch (± one step).
    assert.equal(walled.side[i], 1)
    assert.ok(Math.abs(walled.lateral[i]) > 8.5)
    assert.ok(walled.t[i] > wallFrom - 6 / L && walled.t[i] < wallTo + 6 / L, `t ${((walled.t[i] - wallFrom) * L).toFixed(1)} u del muro, lat ${walled.lateral[i].toFixed(1)}`)
  }
  assert.ok(hidden > 50, `${hidden} plazas tras el muro`)
  // The same walled world planned by the published street (5d231f7) and by today's without the quiet paths: the
  // same spots, to the bit, and the same dice — the front (and the step-aside bits) roll nothing and move nothing.
  let rollsPub = 0
  let rollsNow = 0
  const sPub = worldStream('street-life')
  const sNow = worldStream('street-life')
  const world = { blocked, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }
  const pub = PUBLISHED.planStreetSpots(track, world, () => (rollsPub++, sPub()))
  const now = planStreetSpots(track, world, () => (rollsNow++, sNow()), { quiet: false })
  assert.equal(rollsNow, rollsPub)
  assert.equal(now.count, pub.count)
  for (const k of ['x', 'y', 'z', 't', 'side', 'lateral', 'run', 'bikes', 'runStart', 'runLength', 'bucketStart', 'bucketSpots', 'walkOnly'] as const) assert.deepEqual(now[k], pub[k], k)
  assert.deepEqual(now.refused, pub.refused)
  assert.ok(now.front.includes(0) && now.front.includes(1))
})

test('calle con vida: la gente se gasta donde la cabina mira — llegadas delante, nadie a más de 25 u por detrás', () => {
  const life = new StreetLife(spots, makeSink(120), mulberry(33), { life: true, kids: false })
  let behindOut = 0
  let ahead = 0
  let alive = 0
  drive(life, 1800, 40, 'nagoya', (f, _n, _w, k) => {
    if (k < 900) return
    for (let i = 0; i < life.cap; i++) {
      if (!life.kindOf(i)) continue
      const q = life.positionOf(i)
      const along = (q.x - f.eye.x) * f.fwdX! + (q.z - f.eye.z) * f.fwdZ!
      alive++
      if (along > 0) ahead++
      if (along < -STREET_LIFE.behindRelease - 1) behindOut++
    }
  }, 13, 1, 60, 1, true)
  assert.equal(behindOut, 0, 'nadie se queda muy por detrás de la cámara')
  assert.ok(ahead / alive > 0.8, `${((100 * ahead) / alive).toFixed(0)} % por delante`)
})

test('colegiales: ninguno se va a la vista — al acabar su hora siguen andando hasta dejar de verse; solo el tope (20:00) los quita delante de una cámara quieta', () => {
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
  const seenAt = (f: StreetFrame, x: number, y: number, z: number) => {
    sphere.center.set(x, y + 0.9, z)
    return sphere.center.distanceTo(f.eye) < STREET.lodDistance + STREET.frustumPad && f.frustum!.intersectsSphere(sphere)
  }
  let before = 0
  let after = 0
  let lateInView = 0
  let runs = 0
  let emptied = 0
  // A still cab past the station (at a stand, or stopped), the clock from 16:18 at ×1 and at the menu's ×4.
  for (const station of ['yokohama', 'kamakura', 'nagoya'])
    for (const scale of [1, 4])
      for (const seed of [1, 2]) {
        const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
        const sink = sinkOf(life)
        const hourAt = (k: number) => 16.3 + (k / 60) * scale / 20
        const frames = Math.ceil(((SCHOOL.leaveBy + 0.3 - 16.3) * 20 * 60) / scale)
        drive(life, frames, 0, station, (f, _n, w) => {
          // Every arrival and departure of the frame where it happened (adults and children alike).
          if (!w.reseeded)
            for (let e = 0; e < life.eventCount; e++) {
              if (!seenAt(f, life.events[e * 3], life.events[e * 3 + 1], life.events[e * 3 + 2])) continue
              if (f.hour! < SCHOOL.leaveBy) before++
              else after++
            }
          if (f.hour! <= SCHOOL.windows[1][1] + 0.25 || f.hour! >= SCHOOL.leaveBy) return
          for (let i = 0; i < life.cap; i++) {
            if (!life.isKid(i)) continue
            const q = life.positionOf(i)
            if (seenAt(f, q.x, sink.offsets[(sink.base + i) * 3 + 1], q.z)) lateInView++
          }
        }, hourAt, 1, 120, undefined, true)
        runs++
        if (life.kidCount === 0) emptied++
      }
  assert.equal(before, 0, `${before} altas o bajas a la vista antes de las ${SCHOOL.leaveBy}:00`)
  // They are still there after their hours (walking, turning at their walkway's ends) — not taken away.
  assert.ok(lateInView > 1000, `${lateInView} niño-fotogramas a la vista tras su hora`)
  // The backstop: past leaveBy nobody is left, even with a camera that never looks away (the measured exception).
  assert.equal(emptied, runs)
  assert.ok(after > 0, 'el tope se ejerce')
  // …and only for a camera standing still: a cab on the move past 20:00 sees nobody go (it leaves them behind).
  let movingAfter = 0
  let outAt20 = 0
  for (const station of ['yokohama', 'kamakura', 'nagoya'])
    for (const seed of [1, 2, 3]) {
      const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
      let counted = false
      let last = 0
      drive(life, Math.ceil(((SCHOOL.leaveBy + 0.4 - 16.8) * 20 * 60) / 4), 20, station, (f, _n, w) => {
        if (!counted && f.hour! >= SCHOOL.leaveBy) {
          counted = true
          outAt20 += last
        }
        last = life.kidCount
        if (w.reseeded || f.hour! < SCHOOL.leaveBy) return
        for (let e = 0; e < life.eventCount; e++) if (seenAt(f, life.events[e * 3], life.events[e * 3 + 1], life.events[e * 3 + 2])) movingAfter++
      }, (k) => 16.8 + (k / 60) * 4 / 20, 1, -40, undefined, true)
    }
  assert.ok(outAt20 > 0, 'quedan niños a las 20:00 delante de una cabina en marcha')
  assert.equal(movingAfter, 0, `${movingAfter} se van a la vista de una cabina en marcha tras el tope`)
})


test('calle con vida: nadie atraviesa una fila de colegiales — el adulto se aparta de verdad (también parado), sin saltos y solo hacia un lado que el plan validó', () => {
  // The whole sweep (3 places × 2 bustles × 12 seeds, 72 drives of 40 s: 7 s of the battery) is a measure:
  // `node --experimental-strip-types scripts/measure/npcSweeps.ts aside`. Here, the six cases that fail without each
  // guard it holds — the side the plan validated (sideTaken's `bits`), the ease at sideRate, a stander that steps
  // (mutants of each, checked against the whole sweep and these cases).
  const r = sweepAside([
    { station: 'nagoya', plan: 'open', bustle: 0, seed: 5 },
    { station: 'nagoya', plan: 'open', bustle: 1, seed: 8 },
    { station: 'kamakura', plan: 'open', bustle: 0, seed: 1 },
    { station: 'kamakura', plan: 'open', bustle: 1, seed: 9 },
    { station: 'nagoya', plan: 'walled', bustle: 0, seed: 2 },
    { station: 'nagoya', plan: 'walled', bustle: 1, seed: 11 },
  ])
  assert.ok(r.pairs > 1000 && r.asideMoves > 1000, `${r.pairs} encuentros, ${r.asideMoves} pasos a un lado`)
  assert.ok(r.pausedAside > 0, 'también se aparta quien está parado')
  assert.ok(r.closest >= 0.55, `un adulto a ${r.closest.toFixed(2)} u de un niño de una fila`)
  assert.ok(r.maxEase <= ASIDE_EASE_MAX, `paso a un lado de ${r.maxEase.toFixed(3)} u en un fotograma`)
  assert.ok(r.maxJump <= ASIDE_EASE_MAX + 1e-3, `un adulto salta ${r.maxJump.toFixed(3)} u de más en un fotograma`)
  assert.equal(r.wrongSide, 0, 'apartado hacia un lado que el plan no validó')
  assert.ok(r.stillSteps > 100 && r.stillSlides === 0, `${r.stillSteps} pasos a un lado de quien estaba quieto, ${r.stillSlides} deslizándose`)
})

test('calle con vida: sin ningún lado libre la fila no tiembla ni atraviesa a nadie — el adulto sale de su camino o la fila da la vuelta una vez', () => {
  // The whole sweep (3 places × 2 bustles × 12 seeds: 5.5 s of the battery) is a measure:
  // `node --experimental-strip-types scripts/measure/npcSweeps.ts noside`. Here, a case per place and bustle, each of
  // which fails without the file's turn guards (turnFile's turnCool and turnAgain, adultWaits' SCHOOL.adultWait).
  const r = sweepNoSide(['nagoya', 'kamakura', 'takayama'].flatMap((station) => [0, 1].map((bustle) => ({ station, bustle, seed: 1 }))))
  // (The whole sweep: > 1000 encounters and > 100 turns; these six cases, 9.456 and 57.)
  assert.ok(r.pairs > 1000 && r.turns > 30, `${r.pairs} encuentros, ${r.turns} vueltas`)
  assert.ok(r.closest >= 0.55, `un adulto a ${r.closest.toFixed(2)} u de un niño de una fila`)
  assert.equal(r.rapid, 0, `${r.rapid} vueltas a menos de medio segundo de la anterior`)
})

test('colegiales: una fila anda de verdad — solo en un camino con sitio (SCHOOL.walkFree más su largo), nunca va y viene sobre sí misma', () => {
  // A still cab (at a stand) with the clock running, at school time: every file on a walkway it fits with room to
  // walk, and over any 10 s of its life a file covers ground (the revision's file of 5 stayed on one pixel for 73 s
  // on a walkway of 5 spots, turning every few seconds).
  type Inner = KidInner & { toDir: Int8Array; crossP: Float32Array }
  assert.ok(fileRunMin(SCHOOL.fileMin) >= SCHOOL.walkFree + 1 && fileRunMin(SCHOOL.excursionMax) * STREET.pitch >= (SCHOOL.excursionMax - 1) * SCHOOL.gap + SCHOOL.walkFree * STREET.pitch)
  let files = 0
  let windows = 0
  let minExtent = Infinity
  for (const [station, hour] of [['nagoya', 16.4], ['nagoya', 7.6], ['kamakura', 8], ['takayama', 8], ['tokyo', 15]] as const)
    for (let seed = 1; seed <= 4; seed++) {
      const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as Inner
      const track1 = new Map<number, { slot: number; p: number[] }>()
      drive(life, 3600, 0, station, (_f, _n, w) => {
        if (w.reseeded) track1.clear()
        const sizes = new Map<number, number>()
        // (Files on their way: children waiting together, SCHOOL.gather*, stand on a short stretch by design.)
        // (Nor a file waiting for a grown-up in its way, crossHold: it waits, then turns or waits milling.)
        for (let i = 0; i < life.cap; i++) if ((life.isKid(i) || life.isTeacher(i)) && life.kindOf(i) === 'walk' && !(life as unknown as { crossWait: Uint8Array }).crossWait[i]) sizes.set(life.groupOf(i), (sizes.get(life.groupOf(i)) ?? 0) + 1)
        for (const [g, n] of sizes) {
          let slot = -1
          for (let i = 0; i < life.cap && slot < 0; i++) if ((life.isKid(i) || life.isTeacher(i)) && life.kindOf(i) === 'walk' && life.groupOf(i) === g && !(life as unknown as { crossWait: Uint8Array }).crossWait[i]) slot = i
          // A group setting off from its short waiting stretch already has
          // its full walkway reserved. Positions on the two runs are local.
          const current = X.run[slot]
          const run = X.toRun[slot] < 0 ? current : X.toRun[slot]
          const room = spots.kidHi![run] - spots.kidLo![run] + 1
          assert.ok(room >= fileRunMin(n), `una fila de ${n} en un camino de ${room} plazas`)
          let position = X.pos[slot] * STREET.pitch
          if (run !== current) {
            assert.equal(run, spots.linkRun![current])
            // Express the approach in the destination's coordinates. The
            // change of local origin must not count as distance walked.
            const end = X.dir[slot] > 0 ? spots.runLength[current] - 1 : 0
            const a = spots.runStart[current] + end, b = X.toSpot[slot]
            const link = Math.hypot(spots.x[a] - spots.x[b], spots.z[a] - spots.z[b])
            const left = Math.abs(end - X.pos[slot]) * STREET.pitch + link - X.crossP[slot]
            position = (b - spots.runStart[run]) * STREET.pitch - X.toDir[slot] * left
          }
          let tr = track1.get(g)
          if (!tr || tr.slot !== slot || life.groupOf(tr.slot) !== g) {
            tr = { slot, p: [] }
            track1.set(g, tr)
            files++
          }
          tr.p.push(position)
          if (tr.p.length >= 600 && tr.p.length % 60 === 0) {
            const win = tr.p.slice(-600)
            const extent = Math.max(...win) - Math.min(...win)
            windows++
            minExtent = Math.min(minExtent, extent)
          }
        }
      }, (k) => hour + k / 60 / 20)
    }
  assert.ok(files >= 10 && windows > 100, `${files} filas, ${windows} ventanas de 10 s`)
  assert.ok(minExtent >= 4, `una fila recorre solo ${minExtent.toFixed(2)} u en 10 s`)
})

test('colegiales: una fila se va entera y fuera de la vista — un maestro nunca deja a su clase, ni sobra medio grupo', () => {
  let left = 0
  let partial = 0
  let inView = 0
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
  for (const [station, from, to] of [['yokohama', 8.9, 9.7], ['nagoya', 13.6, 14.6], ['tokyo', 16.9, 17.8], ['kamakura', 10.5, 11.5]] as const)
    for (let seed = 1; seed <= 4; seed++) {
      const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
      const H = life as unknown as { home: Uint8Array }
      let prev = new Map<number, number>()
      let prevHome = new Set<number>()
      drive(life, Math.round((to - from) * 20 * 60), 20, station, (f, _n, w) => {
        const now = new Map<number, number>()
        const home = new Set<number>()
        const teacher = new Set<number>()
        for (let i = 0; i < life.cap; i++) if (life.isKid(i) || life.isTeacher(i)) {
          now.set(life.groupOf(i), (now.get(life.groupOf(i)) ?? 0) + 1)
          if (H.home[i]) home.add(life.groupOf(i))
          if (life.isTeacher(i)) teacher.add(life.groupOf(i))
        }
        if (!w.reseeded) {
          for (const [g, n] of prev) {
            const m = now.get(g) ?? 0
            if (m === 0) left++
            // (A school file going home walks off the end of its walkway nobody sees one child at a time, each out of
            // view where the one before went: an outing, with its teachers, still goes as one.)
            else if (m !== n && !(prevHome.has(g) && !teacher.has(g))) partial++
          }
          // Nobody (child, teacher or anyone) comes or goes in view.
          for (let e = 0; e < life.eventCount; e++) {
            sphere.center.set(life.events[e * 3], life.events[e * 3 + 1] + 0.9, life.events[e * 3 + 2])
            if (sphere.center.distanceTo(f.eye) < STREET.lodDistance + STREET.frustumPad && f.frustum!.intersectsSphere(sphere)) inView++
          }
        }
        prev = now
        prevHome = home
      }, (k) => from + k / 60 / 20, undefined, 60, undefined, true)
    }
  assert.ok(left > 10, `${left} filas se han ido`)
  assert.equal(partial, 0, `${partial} veces se fue solo parte de una fila`)
  assert.equal(inView, 0, `${inView} altas o bajas a la vista`)
})

test('colegiales: las filas van por donde la cabina las ve — el plan pregunta al mundo por la línea de vista, y la fila lo prefiere', () => {
  // A row of houses (solid from the ground up) at lateral 10.6 on side +1 past Nagoya: the lanes behind it are not
  // seen from the approach; in front of it, and on the other side, they are.
  const { from, to, world } = wallWorld('nagoya', 40, 400, 10.6)
  const walled = planStreetSpots(track, world, worldStream('street-life'), { quiet: true })
  let hidden = 0
  let shown = 0
  for (let i = 0; i < walled.count; i++) {
    const len = walled.run[i] < 0 ? 0 : walled.runLength[walled.run[i]]
    const gather = len >= SCHOOL.gatherRun && Math.abs(walled.lateral[walled.runStart[walled.run[i]]]) <= SCHOOL.gatherLat
    if (len < fileRunMin(SCHOOL.fileMin) && !gather) {
      assert.equal(walled.sight[i], 0, 'solo se pregunta en los caminos de una fila o de su 集合場所')
      continue
    }
    // (Well inside the stretch: the eyes 20–70 u short of the spot all look past the houses.)
    const inside = walled.t[i] > from + 80 / L && walled.t[i] < to - 2 / L
    if (inside && walled.side[i] === 1 && walled.lateral[i] > 12) {
      assert.equal(walled.sight[i], 0, `tras las casas (lat ${walled.lateral[i].toFixed(1)}) se ve desde ${walled.sight[i]} ojos`)
      hidden++
    }
    if (inside && walled.side[i] === -1) {
      assert.equal(walled.sight[i], SCHOOL.sightEyes.length)
      shown++
    }
  }
  assert.ok(hidden > 10 && shown > 10, `${hidden} ocultas, ${shown} a la vista`)
  // The dice are the plan's own: the sight asks the world and rolls nothing.
  const plain = planStreetSpots(track, world, worldStream('street-life'), { quiet: true, sight: false })
  assert.deepEqual(Array.from(plain.x), Array.from(walled.x))
  assert.ok(plain.sight.every((v) => v === 0))
  // The files: a walkway the cab sees is taken SCHOOL.sightWeight times as often as one it does not (asked of the
  // real pick, at an eye in the walled stretch where both kinds are in reach).
  const seenRun = (run: number) => {
    let sum = 0
    for (let q = 0; q < walled.runLength[run]; q++) sum += walled.sight[walled.runStart[run] + q]
    return sum / walled.runLength[run] >= SCHOOL.sightRun
  }
  const life = new StreetLife(walled, makeSink(120), mulberry(3), { life: true, kids: true })
  let eye: StreetFrame | null = null
  drive(life, 1, 0, 'nagoya', (f) => (eye = f), 7.6, undefined, 160)
  const pick = (life as unknown as { pickFileRun(f: StreetFrame, minLen: number, maxDist: number, ahead: boolean): number }).pickFileRun.bind(life)
  const freq = new Map<number, number>()
  for (let k = 0; k < 40000; k++) {
    const run = pick(eye!, fileRunMin(SCHOOL.fileMin), STREET.radius, false)
    if (run >= 0) freq.set(run, (freq.get(run) ?? 0) + 1)
  }
  let seenN = 0
  let seenSum = 0
  let hidN = 0
  let hidSum = 0
  for (const [run, c] of freq) {
    if (seenRun(run)) {
      seenN++
      seenSum += c
    } else {
      hidN++
      hidSum += c
    }
  }
  assert.ok(seenN >= 3 && hidN >= 3, `${seenN} caminos a la vista y ${hidN} ocultos en el alcance`)
  const ratio = seenSum / seenN / (hidSum / hidN)
  assert.ok(ratio > SCHOOL.sightWeight * 0.7 && ratio < SCHOOL.sightWeight * 1.4, `un camino a la vista ${ratio.toFixed(1)} veces más elegido`)
  // The veil (Tokyo's start, caps floating over a hedge): seen whole or not at all. Behind houses a child is not seen
  // at all — allowed, nothing veiled (veiling those too left Fukuoka, Fushimi-inari and Dotonbori without a child).
  const veiledRunOf = (sp: typeof walled) => (run: number) => {
    for (let q = 0; q < sp.runLength[run]; q++) if (sp.veil![sp.runStart[run] + q]) return true
    return false
  }
  let behind = 0
  for (let i = 0; i < walled.count; i++) {
    const inside = walled.t[i] > from + 80 / L && walled.t[i] < to - 2 / L
    if (inside && walled.side[i] === 1 && walled.lateral[i] > 12 && walled.run[i] >= 0 && walled.runLength[walled.run[i]] >= fileRunMin(SCHOOL.fileMin)) {
      assert.equal(walled.veil![i], 0, `tras las casas (lat ${walled.lateral[i].toFixed(1)}) velada: ahí no se ve nada`)
      behind++
    }
  }
  assert.ok(behind > 10, `${behind} plazas tras las casas`)
  // Behind a wall as high as a child's chest (0.9) the cap shows over it and the waist does not: veiled, and no
  // file is ever picked there. Far enough behind it (the lanes from lat 15 on) the waist clears it again.
  const low = wallWorld('nagoya', 40, 400, 10.6, 0.9)
  const lowSpots = planStreetSpots(track, low.world, worldStream('street-life'), { quiet: true })
  assert.deepEqual(Array.from(lowSpots.x), Array.from(walled.x), 'el velo no tira dados ni mueve plazas')
  const veiledLow = veiledRunOf(lowSpots)
  let veiledNear = 0
  let clearFar = 0
  for (let i = 0; i < lowSpots.count; i++) {
    const inside = lowSpots.t[i] > low.from + 80 / L && lowSpots.t[i] < low.to - 2 / L
    if (!inside || lowSpots.side[i] !== 1 || lowSpots.run[i] < 0 || lowSpots.runLength[lowSpots.run[i]] < fileRunMin(SCHOOL.fileMin)) continue
    if (lowSpots.lateral[i] > 11 && lowSpots.lateral[i] < 13) {
      assert.ok(veiledLow(lowSpots.run[i]), `tras el muro bajo (lat ${lowSpots.lateral[i].toFixed(1)}) solo asomaría la gorra`)
      veiledNear++
    }
    if (lowSpots.lateral[i] > 15 && !veiledLow(lowSpots.run[i])) clearFar++
  }
  assert.ok(veiledNear > 10 && clearFar > 10, `${veiledNear} plazas veladas pegadas al muro bajo, ${clearFar} lejos sin velo`)
  const lowLife = new StreetLife(lowSpots, makeSink(120), mulberry(3), { life: true, kids: true })
  let lowEye: StreetFrame | null = null
  drive(lowLife, 1, 0, 'nagoya', (f) => (lowEye = f), 7.6, undefined, 160)
  const lowPick = (lowLife as unknown as { pickFileRun(f: StreetFrame, minLen: number, maxDist: number, ahead: boolean): number }).pickFileRun.bind(lowLife)
  // A file walks only its walkway's unveiled stretch (kidLo…kidHi): a walkway veiled near the wall keeps its
  // children off those spots, and the stretch is the longest without one (revision: veiling whole walkways on their
  // first veiled spot left Hiroshima and Fushimi-inari without a child).
  const inStretch = (run: number) => {
    for (let q = lowSpots.kidLo![run]; q <= lowSpots.kidHi![run]; q++) if (lowSpots.veil![lowSpots.runStart[run] + q]) return false
    return true
  }
  let partial = 0
  for (let r = 0; r < lowSpots.runCount; r++) {
    if (!veiledLow(r)) continue
    assert.ok(inStretch(r), `el tramo de los niños del camino ${r} pisa una plaza velada`)
    const lenK = lowSpots.kidHi![r] - lowSpots.kidLo![r] + 1
    if (lenK > 0 && lenK < lowSpots.runLength[r]) partial++
    let longest = 0
    let at = 0
    for (let k = 0; k <= lowSpots.runLength[r]; k++) {
      if (k < lowSpots.runLength[r] && !lowSpots.veil![lowSpots.runStart[r] + k]) continue
      longest = Math.max(longest, k - at)
      at = k + 1
    }
    assert.equal(Math.max(0, lenK), longest, `el tramo del camino ${r} es el más largo sin velo`)
  }
  assert.ok(partial > 0, 'algún camino velado en parte conserva su tramo para los niños')
  for (let k = 0; k < 4000; k++) {
    const run = lowPick(lowEye!, fileRunMin(SCHOOL.fileMin), STREET.radius, false)
    if (run >= 0) assert.ok(inStretch(run) && lowSpots.kidHi![run] - lowSpots.kidLo![run] + 1 >= fileRunMin(SCHOOL.fileMin), `camino ${run} elegido fuera de su tramo`)
  }
  // …and, living, no child (nor an outing's teacher) ever stands or walks outside it.
  for (const hour of [7.6, 15.2]) {
    const kidLife = new StreetLife(lowSpots, makeSink(120), mulberry(5), { life: true, kids: true })
    const KX = kidLife as unknown as KidInner & { toRun: Int32Array; teacher: Uint8Array; crossing: Uint8Array }
    let watched = 0
    drive(kidLife, 2400, 0, 'nagoya', () => {
      for (let i = 0; i < kidLife.cap; i++) {
        if (!kidLife.kindOf(i) || (!kidLife.isKid(i) && KX.teacher[i] !== 1) || KX.toRun[i] >= 0) continue
        const r = KX.run[i]
        // (A group crossing to its walkway is between two: SCHOOL.link*.)
        if (KX.crossing[i]) continue
        watched++
        assert.ok(KX.pos[i] >= lowSpots.kidLo![r] - 1e-4 && KX.pos[i] <= lowSpots.kidHi![r] + 1e-4, `niño en ${KX.pos[i].toFixed(2)} fuera de su tramo ${lowSpots.kidLo![r]}…${lowSpots.kidHi![r]}`)
      }
    }, hour, undefined, 160)
    assert.ok(watched > 1000, `${watched} niño-fotogramas vigilados`)
  }
  // A row of posts as high (a fence's, every 10 u) hides no body: nothing veiled behind it.
  const posts = wallWorld('nagoya', 40, 400, 10.6, 0.9, 10)
  const postSpots = planStreetSpots(track, posts.world, worldStream('street-life'), { quiet: true })
  let postsSeen = 0
  for (let i = 0; i < postSpots.count; i++) {
    const inside = postSpots.t[i] > posts.from + 80 / L && postSpots.t[i] < posts.to - 2 / L
    if (!inside || postSpots.side[i] !== 1 || postSpots.run[i] < 0 || postSpots.runLength[postSpots.run[i]] < fileRunMin(SCHOOL.fileMin)) continue
    assert.equal(postSpots.veil![i], 0, `tras unos postes (lat ${postSpots.lateral[i].toFixed(1)}) velada`)
    postsSeen++
  }
  assert.ok(postsSeen > 10, `${postsSeen} plazas tras los postes`)
  assert.ok(plain.veil === undefined || plain.veil.every((v) => v === 0), 'sin vista no hay velo')
})

test('colegiales: una fila nace dentro del tramo de su camino (kidLo…kidHi), también donde el velo de la rejilla parte el camino', () => {
  // The game's world asks the veil through its grid (test/support/veilWorld.ts): a low wall at lateral 10.6 past
  // Nagoya veils the spots right behind it, and the walkways through them keep a stretch for the children. A file is
  // placed on that stretch, head and tail (revision: placed on the whole walkway, a child could stand where only its
  // cap shows over the wall).
  const { world } = veilWorld(track, 'nagoya', [{ from: 40, to: 400, lat: 10.6, bottom: 0, top: 0.9, kind: 'wall' }], { crossings: PARCEL_CROSSINGS, ground, lotMarks: true })
  const sp = planStreetSpots(track, world, worldStream('street-life'), { quiet: true })
  let spawned = 0
  let onPartial = 0
  for (const from of [100, 160, 240, 320])
    for (let seed = 1; seed <= 10; seed++) {
      const life = new StreetLife(sp, makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as KidInner & { kidFile(f: StreetFrame, wantView: number, maxDist: number): boolean }
      let eye: StreetFrame | null = null
      drive(life, 1, 0, 'nagoya', (f) => (eye = f), 15.2, undefined, from)
      for (let k = 0; k < 30; k++) X.kidFile(eye!, 0, STREET.radius)
      for (let i = 0; i < life.cap; i++) {
        if (!life.kindOf(i) || !life.isKid(i)) continue
        const r = X.run[i]
        spawned++
        if (sp.kidHi![r] - sp.kidLo![r] + 1 < sp.runLength[r]) onPartial++
        assert.ok(X.pos[i] >= sp.kidLo![r] - 1e-4 && X.pos[i] <= sp.kidHi![r] + 1e-4, `niño en ${X.pos[i].toFixed(2)} fuera de su tramo ${sp.kidLo![r]}…${sp.kidHi![r]}`)
      }
    }
  assert.ok(spawned > 1000 && onPartial > 100, `${spawned} niños, ${onPartial} en caminos partidos por el velo`)
})

test('colegiales: acabada su hora, una fila vuelve a casa por el extremo de su camino que nadie ve (no va y viene hasta el tope)', () => {
  // A still cab after school (17:15): the files whose walkway has one end out of view turn for it and go there; the
  // revision found files walking the same stretch to and fro until the backstop took them at 20:00 in view.
  // The whole sweep (6 places × 2 distances × 3 seeds) lives in scripts/measure/npcSweeps.ts home.
  // The extended ring has a second visible file at Yokohama in seed 2.
  const r = sweepHome([
    { station: 'tokyo', from: 40, seed: 3 },
    { station: 'yokohama', from: 120, seed: 1 },
    { station: 'yokohama', from: 120, seed: 2 },
    { station: 'yokohama', from: 120, seed: 3 },
    { station: 'ginza', from: 120, seed: 2 },
    { station: 'susukino', from: 40, seed: 3 },
  ])
  assert.ok(r.watched >= 6, `${r.watched} filas con un extremo fuera de la vista`)
  assert.ok(r.gone / r.watched >= 0.66, `${r.gone} de ${r.watched} se han ido antes de las 19:54`)
})

test('colegiales: donde la cabina no ve ningún camino largo, los niños esperan juntos (集合場所) en un tramo corto que sí ve, y los adultos no los atraviesan', () => {
  // The test plan as Kamakura's is in the real world: every walkway long enough for a file hidden from the cab, the
  // short stretches near the line seen.
  const shortest = fileRunMin(SCHOOL.fileMin)
  const sight = new Uint8Array(spots.count)
  let stretches = 0
  for (let r = 0; r < spots.runCount; r++) {
    const a = spots.runStart[r]
    const len = spots.runLength[r]
    if (len >= shortest || len < SCHOOL.gatherRun || Math.abs(spots.lateral[a]) > SCHOOL.gatherLat) continue
    stretches++
    for (let q = 0; q < len; q++) sight[a + q] = SCHOOL.sightEyes.length
  }
  // (Nowhere to set off for, SCHOOL.link*: here they wait for good; waitingGroupsSetOff holds the rest.)
  const hidden = { ...spots, sight, linkRun: new Int32Array(spots.runCount).fill(-1) }
  assert.ok(stretches > 50)
  type Inner = { run: Int32Array; pos: Float32Array; millHome: Float32Array; rest: Uint8Array }
  let gathered = 0
  let standing = 0
  let closest = Infinity
  let groups = 0
  for (const station of ['nagoya', 'yokohama'])
    for (let seed = 1; seed <= 4; seed++) {
      const life = new StreetLife(hidden, makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as Inner
      const seenG = new Set<number>()
      drive(life, 1800, 20, station, () => {
        const members = new Map<number, number[]>()
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i)) continue
          if (!members.has(life.groupOf(i))) members.set(life.groupOf(i), [])
          members.get(life.groupOf(i))!.push(i)
        }
        for (const [g, m] of members) {
          // (A file waiting at the end of its walkway, SCHOOL.turnAgain, is not a gathering.)
          if (life.kindOf(m[0]) !== 'stand' || X.rest[m[0]]) continue
          if (!seenG.has(g)) {
            seenG.add(g)
            groups++
            // A short stretch the cab sees, 3 to gatherMax of them, a child's gap apart, all standing.
            const run = X.run[m[0]]
            assert.ok(spots.runLength[run] < shortest && sight[spots.runStart[run]] > 0)
            assert.ok(m.length >= SCHOOL.fileMin && m.length <= SCHOOL.gatherMax, `${m.length} esperando`)
          }
          gathered++
          for (const i of m) {
            assert.equal(life.kindOf(i), 'stand')
            standing++
          }
          // Their places a child's gap apart (each steps about its own: SCHOOL.mill*).
          const ps = m.map((i) => X.millHome[i]).sort((a, b) => a - b)
          for (let k = 1; k < ps.length; k++) assert.ok(Math.abs((ps[k] - ps[k - 1]) * STREET.pitch - SCHOOL.gap) < 1e-3)
          // Nobody walks through them.
          for (const i of m) {
            const a = life.positionOf(i)
            for (let j = 0; j < life.cap; j++) {
              const kind = life.kindOf(j)
              if (!kind || kind === 'bike' || life.isKid(j) || life.isTeacher(j) || X.run[j] !== X.run[i] || life.frameOf(j) < 0) continue
              const b = life.positionOf(j)
              closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z))
            }
          }
        }
      }, 7.6, undefined, 60, undefined, true)
    }
  assert.ok(groups >= 4 && gathered > 1000, `${groups} grupos esperando, ${gathered} fotogramas`)
  assert.ok(closest >= 0.55, `un adulto a ${closest.toFixed(2)} u de un niño que espera`)
  // Where the cab sees the long walkways (the test plan as it is), files walk instead: nobody gathers.
  const life = new StreetLife(spots, makeSink(120), mulberry(1), { life: true, kids: true })
  drive(life, 1200, 20, 'nagoya', () => {
    for (let i = 0; i < life.cap; i++) if (life.isKid(i)) assert.ok(life.kindOf(i) === 'walk' || (life as unknown as Inner).rest[i] === 1)
  }, 7.6, undefined, 60, undefined, true)
})


test('colegiales: al empezar parado en el andén (7:30) no solo esperan — en 20 s una fila anda o un grupo echa a andar a la vista', () => {
  // Rubén's first impression (revision: Tokyo, the cab at the platform, two groups standing and no file walking for
  // the whole of the first 20 s, in every load). The cab's eye where a stop leaves it, the clock at ×1.
  let loads = 0
  let walked = 0
  for (const station of ['tokyo', 'nagoya', 'ginza', 'shinsekai'])
    for (let seed = 1; seed <= 6; seed++) {
      const life = new StreetLife(stationPlan(true), makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as KidInner
      const was = new Float32Array(life.cap * 2).fill(NaN)
      let any = false
      let kids = false
      drive(life, 1200, 0, station, (f) => {
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i)) continue
          kids = true
          const p = life.positionOf(i)
          const moved = Math.hypot(p.x - was[i * 2], p.z - was[i * 2 + 1])
          was[i * 2] = p.x
          was[i * 2 + 1] = p.z
          if (life.kindOf(i) === 'walk' && moved > 0.005 && seenAt(f, p.x, sinkOf(life).offsets[(sinkOf(life).base + i) * 3 + 1], p.z)) any = true
        }
        void X
      }, (k) => 7.5 + k / 1200, undefined, CAB_OFFSET, undefined, true)
      if (!kids) continue
      loads++
      if (any) walked++
    }
  assert.ok(loads >= 16, `${loads} cargas con niños`)
  assert.ok(walked >= loads * 0.8, `solo en ${walked} de ${loads} cargas anda alguno a la vista en 20 s`)
})

test('colegiales: donde nada se enlaza, la vista de la cuneta enseña filas — tras el primer grupo, un camino en cuadro cuenta como visto al cortar', () => {
  // No links (SCHOOL.link*): only the frame decides. Before, every group at a cut whose walkways the approach did not
  // see waited (Tokyo's start: 0 of 10 loads with a file walking).
  let loads = 0
  let files = 0
  for (const station of ['tokyo', 'nagoya', 'ginza', 'shinsekai'])
    for (let seed = 1; seed <= 24; seed++) {
      const life = new StreetLife(stationPlan(false), makeSink(120), mulberry(seed), { life: true, kids: true })
      let walking = false
      let kids = false
      drive(life, 2, 0, station, (f, _n, w) => {
        if (!w.reseeded) return
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i)) continue
          kids = true
          if (life.kindOf(i) === 'walk') walking = true
        }
        void f
      }, 7.5, undefined, CAB_OFFSET, undefined, true)
      if (!kids) continue
      loads++
      if (walking) files++
    }
  assert.ok(loads >= 64, `${loads} cargas con niños`)
  // (Measured on these 96 loads: 85 with a file; without the frame's say (runInFrame) 72 — the bar sits between.)
  assert.ok(files >= loads * 0.8, `solo ${files} de ${loads} cortes con una fila`)
})

test('colegiales: los que esperan se mueven — se giran hacia un amigo, dan un paso o dos y vuelven, marcan el paso; sin patinar, sin pisarse y sin salir de su tramo', () => {
  // Revision: at the cab's distance a weight shift (frames 0/1) is not seen: seven children read as posts for 20 s.
  // Every waiting child in view changes ≥ 3 times every 10 s and steps away from its place at least once in 20 s;
  // a step goes ≤ SCHOOL.millReach along its stretch or a side the plan validated, the feet by the ground covered,
  // never nearer than SCHOOL.gap·SCHOOL.millRoom to anyone.
  let kidsWatched = 0
  let minChanges = Infinity
  let stepped = 0
  let closest = Infinity
  // (Over a platform the slab veils the stretches beyond it, StreetSpots.veil: one station more to watch enough.)
  for (const station of ['tokyo', 'nagoya', 'yokohama', 'kamakura', 'ginza'])
    for (let seed = 1; seed <= 3; seed++) {
      const life = new StreetLife(stationPlan(false), makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as KidInner
      const sink = sinkOf(life)
      const prev = new Map<number, string>()
      const changes = new Map<number, number>()
      const seenN = new Map<number, number>()
      const away = new Set<number>()
      const lastCyc = new Float32Array(life.cap)
      const lastMill = new Uint8Array(life.cap)
      const lastXZ = new Float32Array(life.cap * 2)
      drive(life, 1200, 0, station, (f) => {
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i) || life.kindOf(i) !== 'stand') {
            prev.delete(i)
            continue
          }
          const p = life.positionOf(i)
          const y = sink.offsets[(sink.base + i) * 3 + 1]
          // On its stretch: within reach of its place, a step aside only where the plan allows one.
          const run = X.run[i]
          assert.ok(X.pos[i] >= -1e-6 && X.pos[i] <= spots.runLength[run] - 1 + 1e-6)
          assert.ok(Math.abs(X.pos[i] - X.millHome[i]) * STREET.pitch <= SCHOOL.millReach + 1e-3)
          assert.ok(Math.abs(X.aside[i]) <= STREET_LIFE.sideStep + 1e-6)
          if (X.aside[i] !== 0) {
            const a = spots.runStart[run]
            const k0 = Math.min(spots.runLength[run] - 1, Math.floor(X.pos[i]))
            const k1 = Math.min(spots.runLength[run] - 1, k0 + 1)
            const bit = X.aside[i] > 0 ? ASIDE_OUT : ASIDE_IN
            assert.ok(spots.aside[a + k0] & spots.aside[a + k1] & bit, 'un paso a un lado que el plan no validó')
          }
          for (let j = 0; j < life.cap; j++) {
            if (j === i || !life.kindOf(j) || life.kindOf(j) === 'bike') continue
            const q = life.positionOf(j)
            closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z))
          }
          // Feet: while it moves the cycle advances by the ground covered, exactly.
          const moved = Math.hypot(p.x - lastXZ[i * 2], p.z - lastXZ[i * 2 + 1])
          // (Marking time, SCHOOL.millMarch, runs its frames by the clock: the body does not move.)
          if (prev.has(i) && X.millState[i] !== 3 && lastMill[i] !== 3 && X.cyc[i] > lastCyc[i]) assert.ok(Math.abs(X.cyc[i] - lastCyc[i] - moved * X.fpu[i]) < 1e-3 * Math.max(1, moved * X.fpu[i]), 'los pies patinan')
          if (X.millState[i] === 3) assert.ok(moved < 1e-6, 'marca el paso y se desplaza')
          lastCyc[i] = X.cyc[i]
          lastMill[i] = X.millState[i]
          lastXZ[i * 2] = p.x
          lastXZ[i * 2 + 1] = p.z
          if (Math.abs(X.pos[i] - X.millHome[i]) * STREET.pitch > 0.3 || Math.abs(X.aside[i]) > 0.3) away.add(i)
          if (!seenAt(f, p.x, y, p.z)) continue
          seenN.set(i, (seenN.get(i) ?? 0) + 1)
          const st = `${life.frameOf(i)}|${X.flip[i]}|${p.x.toFixed(2)},${p.z.toFixed(2)}`
          if (prev.has(i) && prev.get(i) !== st) changes.set(i, (changes.get(i) ?? 0) + 1)
          prev.set(i, st)
        }
      }, (k) => 7.5 + k / 1200, undefined, CAB_OFFSET, undefined, true)
      for (const [i, n] of seenN) {
        if (n < 1100) continue
        kidsWatched++
        minChanges = Math.min(minChanges, ((changes.get(i) ?? 0) * 600) / n)
        if (away.has(i)) stepped++
      }
    }
  assert.ok(kidsWatched >= 20, `${kidsWatched} niños esperando a la vista 20 s`)
  assert.ok(minChanges >= 3, `uno cambia solo ${minChanges.toFixed(1)} veces cada 10 s`)
  assert.ok(stepped >= kidsWatched * 0.9, `solo ${stepped} de ${kidsWatched} dan algún paso en 20 s`)
  assert.ok(closest >= SCHOOL.gap * SCHOOL.millRoom - 1e-3, `dos personas a ${closest.toFixed(2)} u`)
})

test('colegiales: un grupo que espera echa a andar como fila por el camino que el plan le enlazó — de uno en uno, con su hueco, sin pisarse ni cruzar a un adulto', () => {
  type Seg = { run: number; R: number; E: number; F: number }
  let setOff = 0
  let joined = 0
  let closestKid = Infinity
  let closestAdult = Infinity
  let closestOther = Infinity
  for (const station of ['tokyo', 'nagoya', 'ginza', 'shinsekai', 'kawasaki', 'yokohama'])
    for (let seed = 1; seed <= 4; seed++) {
      const life = new StreetLife(stationPlan(true), makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as KidInner
      const going = new Map<number, Seg>()
      const done = new Set<number>()
      drive(life, 1800, 0, station, () => {
        const members = new Map<number, number[]>()
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i)) continue
          if (!members.has(X.grp[i])) members.set(X.grp[i], [])
          members.get(X.grp[i])!.push(i)
        }
        for (const [g, m] of members) {
          const on = m.filter((i) => X.toRun[i] >= 0)
          if (on.length > 0 && !going.has(g)) {
            const i = on[0]
            const run = X.run[i]
            const R = X.toRun[i]
            // Set off only along the plan's link, every one of them at once, out of the stretch's end.
            assert.equal(R, spots.linkRun![run])
            assert.equal(on.length, m.length, 'parte del grupo se queda')
            const E = spots.runStart[run] + (spots.linkEnd![run] === 1 ? spots.runLength[run] - 1 : 0)
            const F = spots.linkSpot![run]
            assert.ok(Math.hypot(spots.x[F] - spots.x[E], spots.z[F] - spots.z[E]) <= SCHOOL.linkReach)
            going.set(g, { run, R, E, F })
            setOff++
          }
          const seg = going.get(g)
          if (seg && !done.has(g) && on.length === 0) {
            // On their walkway: one file, one way, a child's gap apart.
            done.add(g)
            joined++
            for (const i of m) assert.equal(X.run[i], seg.R)
            const ws = new Set(m.map((i) => X.dir[i]))
            assert.equal(ws.size, 1, 'la fila no va en un solo sentido')
            const ps = m.map((i) => X.pos[i]).sort((a, b) => a - b)
            for (let k = 1; k < ps.length; k++) assert.ok(Math.abs((ps[k] - ps[k - 1]) * STREET.pitch - SCHOOL.gap) < 0.05, `hueco ${((ps[k] - ps[k - 1]) * STREET.pitch).toFixed(2)} u`)
          }
          if (seg && on.length > 0) {
            for (let a = 0; a < m.length; a++) {
              const p = life.positionOf(m[a])
              for (let b = a + 1; b < m.length; b++) {
                const q = life.positionOf(m[b])
                closestKid = Math.min(closestKid, Math.hypot(p.x - q.x, p.z - q.z))
              }
              // (On the step across; on their stretch and on their walkway a grown-up passes aside, makeWay.)
              for (let j = 0; j < life.cap && X.crossing[m[a]] === 1; j++) {
                const kind = life.kindOf(j)
                if (!kind || kind === 'bike' || X.grp[j] === g) continue
                const q = life.positionOf(j)
                // (Another group's child too: revision, a group crossed 0.42 u from one waiting on its stretch.)
                if (life.isKid(j)) closestOther = Math.min(closestOther, Math.hypot(p.x - q.x, p.z - q.z))
                else closestAdult = Math.min(closestAdult, Math.hypot(p.x - q.x, p.z - q.z))
              }
            }
          }
        }
        // One file to a walkway, the one a group is on its way to included.
        const owner = new Map<number, number>()
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i)) continue
          for (const r of [X.run[i], X.toRun[i]]) {
            if (r < 0) continue
            const o = owner.get(r)
            assert.ok(o === undefined || o === X.grp[i], `el camino ${r} lo comparten dos grupos`)
            owner.set(r, X.grp[i])
          }
        }
      }, (k) => 7.5 + k / 1200, undefined, CAB_OFFSET, undefined, true)
    }
  assert.ok(setOff >= 8 && joined >= setOff - 2, `${setOff} grupos echan a andar, ${joined} llegan a su camino`)
  // (Round the corner out of the stretch, ≤ 90° (the plan's link goes on past its end): the chord of the gap.)
  assert.ok(closestKid >= SCHOOL.gap / Math.SQRT2 - 0.02, `dos niños a ${closestKid.toFixed(2)} u al echar a andar`)
  // Two bodies apart at least (revision: 0.5 let an adult stand 0.6 u from where the children landed).
  assert.ok(closestAdult >= 2 * STREET.bodyR, `un adulto a ${closestAdult.toFixed(2)} u de un niño que cruza`)
  assert.ok(closestOther >= 2 * STREET.bodyR, `un niño de otro grupo a ${closestOther.toFixed(2)} u de uno que cruza`)
})

/** Squared distance from (x, z) to segment AB, and between segments AB and CD (0 where they cross), on the ground. */
function sd2(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ux = bx - ax
  const uz = bz - az
  const l = ux * ux + uz * uz
  const q = l > 0 ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / l)) : 0
  return (ax + ux * q - x) ** 2 + (az + uz * q - z) ** 2
}
function ss2(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px)
  if (o(ax, az, bx, bz, cx, cz) * o(ax, az, bx, bz, dx, dz) < 0 && o(cx, cz, dx, dz, ax, az) * o(cx, cz, dx, dz, bx, bz) < 0) return 0
  return Math.min(sd2(ax, az, cx, cz, dx, dz), sd2(bx, bz, cx, cz, dx, dz), sd2(cx, cz, ax, az, bx, bz), sd2(dx, dz, ax, az, bx, bz))
}

test('colegiales: el paso de un grupo que echa a andar no pasa por encima de nadie — el plan lo aparta SCHOOL.linkClear de todo otro camino, con sitio para el grupo entero', () => {
  // Revision: a group crossed from its stretch to its walkway 0.42 u from a child of another group waiting on its
  // own (Nagoya, 15:00); in the real plan 88 of 247 links passed within two bodies of another walkway's spot.
  assert.ok(SCHOOL.linkClear >= 2 * STREET.bodyR)
  let links = 0
  let nearest = Infinity
  for (let r = 0; r < spots.runCount; r++) {
    const R = spots.linkRun![r]
    if (R < 0) continue
    links++
    const E = spots.runStart[r] + (spots.linkEnd![r] === 1 ? spots.runLength[r] - 1 : 0)
    const F = spots.linkSpot![r]
    assert.equal(spots.run[F], R)
    const D = Math.hypot(spots.x[F] - spots.x[E], spots.z[F] - spots.z[E])
    for (let q = 0; q < spots.count; q++) {
      const rq = spots.run[q]
      if (rq < 0 || rq === r || rq === R || Math.abs(spots.x[q] - spots.x[E]) > 40 || Math.abs(spots.z[q] - spots.z[E]) > 40) continue
      nearest = Math.min(nearest, Math.sqrt(sd2(spots.x[q], spots.z[q], spots.x[E], spots.z[E], spots.x[F], spots.z[F])))
      if (q + 1 < spots.count && spots.run[q + 1] === rq) nearest = Math.min(nearest, Math.sqrt(ss2(spots.x[q], spots.z[q], spots.x[q + 1], spots.z[q + 1], spots.x[E], spots.z[E], spots.x[F], spots.z[F])))
    }
    // Room on the walkway past F for the largest group, the last of them still on the step (setOff needs no check).
    const at = F - spots.runStart[R]
    assert.ok(Math.max(at, spots.runLength[R] - 1 - at) * STREET.pitch >= (SCHOOL.gatherMax - 1) * SCHOOL.gap + D + SCHOOL.gap)
  }
  assert.ok(links >= 150, `${links} enlaces`)
  assert.ok(nearest >= SCHOOL.linkClear - 1e-4, `un paso a ${nearest.toFixed(2)} u de otro camino`)
})

test('colegiales: una fila a la vista no va y viene haciendo guardia — como mucho media vuelta cada 30 s; antes espera en el extremo, viva, y luego vuelve', () => {
  // Revision (jugando como Rubén): Takayama at 8:00 and Nara at 16:30, a file of 6 and two of 3 turning in a block
  // every 7–9 s over 4–6 m of a short walkway, in full view, for as long as the train stood there.
  // The whole sweep (5 places × 4 seeds × 2 plans: 3.3 s of the battery) is a measure:
  // `node --experimental-strip-types scripts/measure/npcSweeps.ts shuttle`. Here, four cases that fail without
  // SCHOOL.turnAgain at an end (turnGroups) or at a grown-up (turnFile).
  type Inner = KidInner & { rest: Uint8Array }
  const r = sweepShuttle([
    { station: 'ginza', hour: 8, seed: 2, plan: 'spots' },
    { station: 'ginza', hour: 8, seed: 3, plan: 'spots' },
    { station: 'takayama', hour: 8, seed: 1, plan: 'station' },
    { station: 'takayama', hour: 8, seed: 1, plan: 'spots' },
  ])
  // (The whole sweep: > 20.000 frames of files in view and ≥ 5 files back after a wait; these four, 11.936 and 4.)
  assert.ok(r.groupsSeen > 5000, `${r.groupsSeen} fotogramas de filas a la vista`)
  assert.ok(r.turnsMax <= 1, `una fila da ${r.turnsMax} medias vueltas a la vista en 30 s`)
  assert.ok(r.resumed >= 2, `solo ${r.resumed} filas vuelven tras esperar en el extremo`)
  // Between two grown-ups it cannot pass (makeWay's turnFile) likewise (revision: Takayama, a file shuttled every
  // 5 s between two standing 12 u apart): the second turn inside SCHOOL.turnAgain is a wait.
  type Turner = Inner & { kidTurnT: Float32Array; turnFile(j: number, f: StreetFrame): void; release(i: number): void }
  let waited = 0
  let backMax = 0
  for (let seed = 1; seed <= 4; seed++) {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Turner
    let f0: StreetFrame | null = null
    drive(life, 60, 0, 'nagoya', (_f, next) => {
      f0 = next
    }, 8, undefined, CAB_OFFSET, undefined, true)
    let j = -1
    for (let i = 0; i < life.cap && j < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'walk' && X.toRun[i] < 0) j = i
    if (j < 0) continue
    const m = [...Array(life.cap).keys()].filter((q) => life.kindOf(q) && X.grp[q] === X.grp[j])
    const d0 = X.dir[j]
    for (const q of m) X.turnedT[q] = SCHOOL.turnAgain
    X.turnFile(j, f0!)
    assert.equal(X.dir[j], -d0)
    for (const q of m) X.kidTurnT[q] = 0
    X.turnFile(j, f0!)
    for (const q of m) {
      assert.equal(life.kindOf(q), 'stand')
      assert.equal(X.rest[q], 1)
      assert.equal(X.dir[q], -d0)
    }
    waited++
    // Its wait over (and no grown-up about: one by a child's place holds that child's step back, by design), it walks
    // back as soon as every child is at its place: a moment (SCHOOL.millEvery) and a step there and back at most.
    // Revision: a walkway with no link never stopped its children's steps, and the file waited at the end until all
    // happened to be home at once — 19 s median, p90 41 s, up to 50 s against SCHOOL.turnAgain's 32.
    for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && !life.isKid(q)) X.release(q)
    const still = { ...f0!, hour: 10.5 }
    // (Three seconds of its wait left, milling, then over.)
    const left = 3
    for (const q of m) X.waitT[q] = left
    let t = 0
    while (t < 30 && m.some((q) => life.kindOf(q) && X.rest[q])) {
      life.update(still)
      t += still.dt
    }
    backMax = Math.max(backMax, t - left)
  }
  assert.ok(waited >= 3, `${waited} filas`)
  const bound = SCHOOL.millEvery[1] + (2 * SCHOOL.millReach) / SCHOOL.millSpeed + 0.5
  assert.ok(backMax <= bound, `acabada su espera, la fila tarda ${backMax.toFixed(1)} s en volver (tope ${bound.toFixed(1)} s)`)
})

test('colegiales: una fila que espera en el extremo con un niño retenido por un adulto junto a su plaza sigue viva (nunca 10 s sin que se mueva nadie) y vuelve en cuanto lo sueltan', () => {
  // Revision (escéptico, plan real, Ginza 7:30 parado): with its wait over the file stopped every moment (G) — but one
  // child a grown-up kept off its place could not get home, restOver never fired, and the other four stood frozen in
  // view up to 85 s. While one is held (millHeld) they mill on; let go, the file walks back as soon as all are home.
  type Inner = KidInner & {
    kidTurnT: Float32Array
    millHeld: Uint8Array
    millTo: Float32Array
    idleT: Float32Array
    gait: Uint8Array
    qx: number
    qz: number
    turnFile(j: number, f: StreetFrame): void
    release(i: number): void
    place(i: number): void
    runPoint(run: number, p: number): void
    lo(i: number): number
    hi(i: number): number
  }
  let cases = 0
  let worst = 0
  let heldMin = Infinity
  let backMax = 0
  for (let seed = 1; seed <= 4; seed++) {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Inner
    let f0: StreetFrame | null = null
    drive(life, 60, 0, 'nagoya', (_f, next) => {
      f0 = next
    }, 8, undefined, CAB_OFFSET, undefined, true)
    let j = -1
    for (let i = 0; i < life.cap && j < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'walk' && X.toRun[i] < 0) j = i
    if (j < 0) continue
    const m = [...Array(life.cap).keys()].filter((q) => life.kindOf(q) && X.grp[q] === X.grp[j])
    if (m.length < 3) continue
    for (const q of m) X.turnedT[q] = SCHOOL.turnAgain
    X.turnFile(j, f0!)
    for (const q of m) X.kidTurnT[q] = 0
    X.turnFile(j, f0!)
    if (!m.every((q) => X.rest[q] === 1)) continue
    // One grown-up kept, standing still (no gait: it never moves) at child c's own place; c a step out of it, on its
    // way back. Every other grown-up let go.
    const c = m[0]
    let a = -1
    for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && !life.isKid(q) && !life.isTeacher(q) && life.kindOf(q) !== 'bike') {
      if (a < 0) a = q
      else X.release(q)
    }
    if (a < 0) continue
    const home = X.millHome[c]
    const out = home + (home + 1.2 / STREET.pitch <= X.hi(c) ? 1 : -1) * (1.2 / STREET.pitch)
    X.runPoint(X.run[c], home)
    const ax = X.qx
    const az = X.qz
    const pin = () => {
      X.kind[a] = 1
      X.gait[a] = 0
      X.wx[a] = ax
      X.wz[a] = az
    }
    pin()
    X.pos[c] = out
    X.millTo[c] = out
    X.aside[c] = 0
    X.place(c)
    X.millState[c] = 4
    X.idleT[c] = 0
    // Its wait over.
    for (const q of m) X.waitT[q] = 0
    const still = { ...f0!, hour: 10.5 }
    const sink = sinkOf(life)
    const was = new Float32Array(life.cap * 8).fill(NaN)
    let quiet = 0
    let held = 0
    const watch = () => {
      let moved = false
      for (const q of m) {
        if (q === c) continue
        const b = sink.base + q
        const v = [sink.offsets[b * 3], sink.offsets[b * 3 + 1], sink.offsets[b * 3 + 2], sink.data[b * 3], sink.data[b * 3 + 1], sink.data[b * 3 + 2], sink.misc[b * 2], sink.misc[b * 2 + 1]]
        for (let k = 0; k < 8; k++) {
          if (was[q * 8 + k] !== v[k]) moved = true
          was[q * 8 + k] = v[k]
        }
      }
      quiet = moved ? 0 : quiet + still.dt
      worst = Math.max(worst, quiet)
    }
    let t = 0
    while (t < 25) {
      life.update(still)
      pin()
      t += still.dt
      if (X.millHeld[c] && X.rest[c] && Math.abs(X.pos[c] - home) > 0.2 / STREET.pitch) held += still.dt
      watch()
    }
    heldMin = Math.min(heldMin, held)
    // Let go: back as soon as every child is home (a step there and back, and one more moment at most).
    X.release(a)
    t = 0
    while (t < 30 && m.some((q) => life.kindOf(q) && X.rest[q])) {
      life.update(still)
      t += still.dt
    }
    backMax = Math.max(backMax, t)
    cases++
  }
  assert.ok(cases >= 3, `${cases} filas`)
  assert.ok(heldMin > 24, `el niño retenido solo ${heldMin.toFixed(1)} s (el caso no se sostuvo)`)
  assert.ok(worst <= 10, `con un niño retenido, la fila ${worst.toFixed(1)} s sin que se mueva nadie`)
  const bound = SCHOOL.millEvery[1] + (4 * SCHOOL.millReach) / SCHOOL.millSpeed + 1.5 / SCHOOL.millSpeed + 0.5
  assert.ok(backMax <= bound, `suelto el adulto, la fila tarda ${backMax.toFixed(1)} s en volver (tope ${bound.toFixed(1)} s)`)
})

test('colegiales: nadie se queda como un poste — un grupo a la vista que no puede echar a andar sigue dando pasos (nunca 10 s sin que se mueva nadie)', () => {
  // Revision: Tokyo's start, 1 load in 5: a group of 4 stood 30 s turning on the spot, its walkway taken (setOff
  // gave up each frame, and a group ready to go takes no more steps).
  let worst = 0
  let watched = 0
  for (const station of ['tokyo', 'nagoya', 'ginza', 'shinsekai', 'kawasaki', 'yokohama'])
    for (let seed = 1; seed <= 4; seed++) {
      const life = new StreetLife(stationPlan(true), makeSink(120), mulberry(seed), { life: true, kids: true })
      const was = new Float32Array(life.cap * 2).fill(NaN)
      const still = new Map<number, number>()
      drive(life, 2400, 0, station, (f) => {
        const moved = new Map<number, boolean>()
        const seen = new Set<number>()
        for (let i = 0; i < life.cap; i++) {
          if (!life.isKid(i)) continue
          const g = life.groupOf(i)
          const p = life.positionOf(i)
          if (Math.hypot(p.x - was[i * 2], p.z - was[i * 2 + 1]) > 0.003) moved.set(g, true)
          was[i * 2] = p.x
          was[i * 2 + 1] = p.z
          if (seenAt(f, p.x, sinkOf(life).offsets[(sinkOf(life).base + i) * 3 + 1], p.z)) seen.add(g)
        }
        for (const g of seen) {
          watched++
          const c = moved.get(g) ? 0 : (still.get(g) ?? 0) + f.dt
          still.set(g, c)
          worst = Math.max(worst, c)
        }
      }, (k) => 7.5 + k / 1200, undefined, CAB_OFFSET, undefined, true)
    }
  assert.ok(watched > 20000, `${watched} fotogramas de grupos a la vista`)
  assert.ok(worst <= 10, `un grupo a la vista ${worst.toFixed(1)} s sin que nadie dé un paso`)
})

/**
 * A still cab at `station` (7:30, stationPlan(true)) driven until some group is setting off with a child on the
 * step across: the street, that frame, and the group. Null if none in `frames`.
 */
function crossingAt(station: string, seed: number, frames = 2400): { life: StreetLife; f: StreetFrame; g: number; i: number } | null {
  const life = new StreetLife(stationPlan(true), makeSink(120), mulberry(seed), { life: true, kids: true })
  const X = life as unknown as KidInner
  let found: { life: StreetLife; f: StreetFrame; g: number; i: number } | null = null
  const stop = new Error('found')
  try {
    drive(life, frames, 0, station, (_f, next) => {
      for (let i = 0; i < life.cap; i++) if (life.isKid(i) && X.crossing[i] === 1 && X.toRun[i] >= 0) {
        found = { life, f: next, g: X.grp[i], i }
        throw stop
      }
    }, (k) => 7.5 + k / 1200, undefined, CAB_OFFSET, undefined, true)
  } catch (e) {
    if (e !== stop) throw e
  }
  return found
}

test('colegiales: el grupo que cruza espera, todo él, a quien se le acerque — un adulto a menos de un brazo o un niño de otro grupo más cerca de SCHOOL.linkClear', () => {
  // crossHold had no test (revision: removed, no figure of the sweep changed). Someone put at a crossing child's
  // side: the child, and its whole group, do not move that frame; taken away, they go on.
  type Inner = KidInner & { crossP: Float32Array; crossWait: Uint8Array; place(i: number): void }
  let cases = 0
  // (Over a platform the slab veils the stretches beyond it, StreetSpots.veil: two stations more to find enough.)
  for (const [station, seed] of [['tokyo', 1], ['nagoya', 2], ['ginza', 3], ['shinsekai', 1], ['kawasaki', 4], ['tokyo', 5], ['yokohama', 2], ['nagoya', 4], ['ginza', 1]] as const) {
    const c = crossingAt(station, seed)
    if (!c) continue
    for (const who of ['adult', 'kid'] as const) {
      const c2: { life: StreetLife; f: StreetFrame; g: number; i: number } = who === 'adult' ? c : crossingAt(station, seed)!
      const { life, f, g, i } = c2
      const X = life as unknown as Inner
      // Anybody else (a grown-up standing — a walker there would wait for the children, makeWay — or another
      // group's child) at the crossing child's side, 0.5 u away.
      let j = -1
      for (let q = 0; q < life.cap && j < 0; q++) if (life.kindOf(q) && X.grp[q] !== g && (who === 'adult' ? !life.isKid(q) && life.kindOf(q) === 'stand' && X.run[q] !== X.run[i] : life.isKid(q) && X.toRun[q] < 0)) j = q
      if (j < 0) continue
      const placeJ = () => {
        X.wx[j] = X.wx[i] + 0.5
        X.wz[j] = X.wz[i]
      }
      const before: number = X.crossP[i]
      const members = [...Array(life.cap).keys()].filter((q) => life.kindOf(q) && X.grp[q] === g)
      const at = members.map((q) => [life.positionOf(q).x, life.positionOf(q).z])
      const back = [X.wx[j], X.wz[j]]
      placeJ()
      life.update(f)
      // (A walker is placed again by its step; one standing keeps its place: put back.)
      if (life.kindOf(j) === 'stand') [X.wx[j], X.wz[j]] = back
      assert.equal(X.crossP[i], before, `${who}: el niño sigue cruzando con alguien a 0,5 u`)
      members.forEach((q, k) => assert.ok(Math.hypot(life.positionOf(q).x - at[k][0], life.positionOf(q).z - at[k][1]) < 1e-6, `${who}: el grupo no espera entero`))
      for (let k = 0; k < 120; k++) life.update(f)
      assert.ok(X.crossP[i] > before || X.toRun[i] < 0, `${who}: solo, el grupo no sigue`)
      cases++
    }
  }
  assert.ok(cases >= 6, `${cases} casos`)
})

test('colegiales: un grupo no echa a andar con alguien en su paso — un adulto en el sitio donde va a pisar, o en su propio tramo por delante, lo para hasta que se va; uno quieto detrás de ellos, no', () => {
  // The grown-up check in setOff had no test (revision: removed, groups froze mid-step up to 26 s and an adult
  // stood 0.06 u from a crossing child, all tests green). One standing behind their rear they never meet (revision:
  // Kamakura 15:00, a grown-up boxed between two waiting groups and neither group could leave).
  type Inner = KidInner & { spot: Int32Array; placeAtSpot(i: number, s: number): void; release(i: number): void }
  let cases = 0
  let behindCases = 0
  let behindSet = 0
  for (const [station, seed] of [['tokyo', 1], ['nagoya', 2], ['ginza', 3], ['shinsekai', 1], ['kawasaki', 4], ['yokohama', 2], ['tokyo', 3], ['nagoya', 4], ['ginza', 1], ['kawasaki', 2], ['shinsekai', 3], ['yokohama', 4], ['tokyo', 5], ['kawasaki', 1], ['nagoya', 1], ['ginza', 2], ['otsu', 3], ['naruto', 5]] as const)
    for (const where of ['landing', 'stretch', 'behind'] as const) {
      const life = new StreetLife(stationPlan(true), makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as Inner
      let f0: StreetFrame | null = null
      drive(life, 30, 0, station, (_f, next) => {
        f0 = next
      }, 7.5, undefined, CAB_OFFSET, undefined, true)
      const f = f0!
      // A waiting group that may set off, made ready now.
      let g = -1
      let run = -1
      for (let i = 0; i < life.cap && g < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'stand' && spots.linkRun![X.run[i]] >= 0) {
        g = X.grp[i]
        run = X.run[i]
      }
      if (g < 0) continue
      // (Its walkway free of any file: the only thing in its way, the grown-up put there.)
      let free = true
      for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && life.isKid(q) && X.grp[q] !== g && (X.run[q] === spots.linkRun![run] || X.toRun[q] === spots.linkRun![run])) free = false
      if (!free) continue
      // A grown-up stander put at the spot they would step onto, or at the far spot of their own stretch.
      let j = -1
      for (let q = 0; q < life.cap && j < 0; q++) if (life.kindOf(q) && !life.isKid(q) && life.kindOf(q) !== 'bike') j = q
      if (j < 0) continue
      // Ahead: the spot past the front of the group toward the end they step off at; behind: the far end of the stretch.
      const way0 = spots.linkEnd![run] === 1 ? 1 : -1
      let front = way0 === 1 ? -Infinity : Infinity
      let rear = way0 === 1 ? Infinity : -Infinity
      for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && X.grp[q] === g) {
        front = way0 === 1 ? Math.max(front, X.pos[q]) : Math.min(front, X.pos[q])
        rear = way0 === 1 ? Math.min(rear, X.pos[q]) : Math.max(rear, X.pos[q])
      }
      const last = spots.runLength[run] - 1
      const at =
        where === 'landing'
          ? spots.linkSpot![run]
          : where === 'stretch'
            ? spots.runStart[run] + Math.min(last, Math.max(0, Math.round(front) + way0))
            : spots.runStart[run] + (way0 === 1 ? 0 : last)
      if (where === 'behind' && (rear - (at - spots.runStart[run])) * way0 * STREET.pitch <= STREET.personal) continue
      X.kind[j] = 1
      X.spot[j] = at
      X.run[j] = spots.run[at]
      X.placeAtSpot(j, at)
      for (let q = 0; q < life.cap; q++) if (X.grp[q] === g && life.kindOf(q)) X.waitT[q] = 0
      let set = false
      for (let k = 0; k < 300 && !set; k++) {
        life.update(f)
        assert.equal(life.kindOf(j), 'stand', 'el adulto se fue')
        for (let q = 0; q < life.cap; q++) if (X.grp[q] === g && life.kindOf(q) && X.toRun[q] >= 0) set = true
      }
      if (where === 'behind') {
        behindCases++
        if (set) behindSet++
        continue
      }
      assert.ok(!set, `${where}: echan a andar con un adulto en su paso`)
      // Gone, they set off once their wait (waitMore) is over.
      X.release(j)
      let taken = false
      for (let k = 0; k < 1200 && !set && !taken; k++) {
        life.update(f)
        for (let q = 0; q < life.cap; q++) if (X.grp[q] === g && life.kindOf(q) && X.toRun[q] >= 0) set = true
        // (A file that came onto their walkway meanwhile keeps them waiting, rightly: no case.)
        for (let q = 0; q < life.cap; q++) if (!set && life.kindOf(q) && life.isKid(q) && X.grp[q] !== g && X.run[q] === spots.linkRun![run]) taken = true
      }
      if (taken) continue
      assert.ok(set, `${where}: sin nadie no echan a andar`)
      cases++
    }
  assert.ok(cases >= 8, `${cases} casos`)
  assert.ok(behindCases >= 3 && behindSet >= behindCases / 2, `con un adulto quieto detrás echan a andar ${behindSet} de ${behindCases}`)
})

test('colegiales: un adulto en el tramo por delante para al grupo y se vuelve a mirar en SCHOOL.adultRetry; uno que espera apartado a un paso de su línea, no lo para', () => {
  // setOff asked directly, one frame: a grown-up WALKER on the group's own stretch, ahead of its front. Walking
  // there it holds them, and they ask again in SCHOOL.adultRetry (a full wait missed the moment it is behind them);
  // waiting for them stepped aside (hold, |aside| ≥ sideStep) they pass it a step away (revision: Kamakura 15:00, a
  // grown-up boxed between two waiting groups and neither group could leave).
  type Inner = KidInner & { speed: Float32Array; hold: Uint8Array; place(i: number): void; setOff(f: StreetFrame): void; release(i: number): void }
  let cases = 0
  // Keep the original sweep and cover the additional linked stretches at
  // the new stations, including a walker right in the group's path.
  for (const station of ['tokyo', 'nagoya', 'ginza', 'shinsekai', 'kawasaki', 'yokohama', 'kamakura', 'otsu', 'naruto'])
    for (let seed = 1; seed <= (['nagoya', 'otsu', 'naruto'].includes(station) ? 12 : 4); seed++) {
      const life = new StreetLife(stationPlan(true), makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as Inner
      let f0: StreetFrame | null = null
      drive(life, 30, 0, station, (_f, next) => (f0 = next), 7.5, undefined, CAB_OFFSET, undefined, true)
      let g = -1
      let run = -1
      for (let i = 0; i < life.cap && g < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'stand' && spots.linkRun![X.run[i]] >= 0) {
        g = X.grp[i]
        run = X.run[i]
      }
      if (g < 0) continue
      let free = true
      for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && life.isKid(q) && X.grp[q] !== g && (X.run[q] === spots.linkRun![run] || X.toRun[q] === spots.linkRun![run])) free = false
      if (!free) continue
      // Every other grown-up gone: the one put there is the only one.
      let j = -1
      for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && !life.isKid(q) && !life.isTeacher(q)) {
        if (j < 0) j = q
        else X.release(q)
      }
      if (j < 0) continue
      const way0 = spots.linkEnd![run] === 1 ? 1 : -1
      let front = way0 === 1 ? -Infinity : Infinity
      for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && X.grp[q] === g) front = way0 === 1 ? Math.max(front, X.pos[q]) : Math.min(front, X.pos[q])
      const p = front + way0 * 0.5
      if (p < 0 || p > spots.runLength[run] - 1) continue
      // Every one of them home, its wait over (setOff's own `ready`).
      const ready = () => {
        for (let q = 0; q < life.cap; q++) if (X.grp[q] === g && life.kindOf(q)) {
          X.waitT[q] = 0
          X.millState[q] = 0
          X.aside[q] = 0
        }
      }
      const set = () => {
        for (let q = 0; q < life.cap; q++) if (X.grp[q] === g && life.kindOf(q) && X.toRun[q] >= 0) return true
        return false
      }
      X.kind[j] = 0
      X.kid[j] = 0
      X.grp[j] = -1
      X.run[j] = run
      X.pos[j] = p
      X.dir[j] = -way0 as -1 | 1
      X.speed[j] = 1
      // Walking on their line: held, and asked again in adultRetry.
      X.hold[j] = 0
      X.aside[j] = 0
      X.place(j)
      ready()
      X.setOff(f0!)
      assert.ok(!set(), `${station}: echan a andar con un adulto por delante en su tramo`)
      for (let q = 0; q < life.cap; q++) if (X.grp[q] === g && life.kindOf(q)) assert.ok(Math.abs(X.waitT[q] - SCHOOL.adultRetry) < 1e-6, `vuelven a mirar en ${X.waitT[q].toFixed(1)} s`)
      // Waiting for them a step off their line: they set off past it. (Unless it stands at arm's length of the step
      // across itself — that holds them whatever it does: no case.)
      X.hold[j] = 1
      X.aside[j] = STREET_LIFE.sideStep
      X.place(j)
      const F = spots.linkSpot![run]
      const E = spots.runStart[run] + (spots.linkEnd![run] === 1 ? spots.runLength[run] - 1 : 0)
      const p0 = life.positionOf(j)
      const ex = spots.x[F] - spots.x[E]
      const ez = spots.z[F] - spots.z[E]
      const u = Math.min(1, Math.max(0, ((p0.x - spots.x[E]) * ex + (p0.z - spots.z[E]) * ez) / (ex * ex + ez * ez || 1)))
      if (Math.hypot(p0.x - spots.x[E] - ex * u, p0.z - spots.z[E] - ez * u) < STREET.personal + 0.05) continue
      ready()
      X.setOff(f0!)
      assert.ok(set(), `${station}: no echan a andar con un adulto que les espera apartado`)
      cases++
    }
  assert.ok(cases >= 5, `${cases} casos`)
})

test('colegiales: donde va a pisar un grupo que cruza no espera nadie a menos de un brazo — el que se acerca espera antes, el que ya está encima se da la vuelta, y su acompañante no se queda allí', () => {
  // Revision: an adult waiting for the crossers stood 0.6 u from where the children landed (Yokohama), and one of a
  // pair, just past that spot, was kept there by its partner's wait: 0.09 u.
  type Inner = KidInner & { speed: Float32Array; pauseT: Float32Array; place(i: number): void }
  let cases = 0
  // (Over a platform the slab veils the stretches beyond it, StreetSpots.veil: two stations more to find enough.)
  for (const [station, seed] of [['tokyo', 1], ['nagoya', 2], ['ginza', 3], ['shinsekai', 1], ['kawasaki', 4], ['tokyo', 5], ['yokohama', 2], ['nagoya', 4], ['ginza', 1], ['kawasaki', 2], ['shinsekai', 3], ['yokohama', 4], ['tokyo', 3]] as const) {
    for (const what of ['short', 'on', 'pair'] as const) {
      const c = crossingAt(station, seed)
      if (!c) continue
      const { life, f, i } = c
      const X = life as unknown as Inner
      const R = X.toRun[i]
      const at = X.toSpot[i] - spots.runStart[R]
      const len = spots.runLength[R]
      const walkers: number[] = []
      for (let q = 0; q < life.cap && walkers.length < 2; q++) if (life.kindOf(q) === 'walk' && !life.isKid(q) && X.grp[q] < 0) walkers.push(q)
      if (walkers.length < 2) continue
      // Walking +1 along R towards the spot, `d` u short of it (negative: past it).
      const put = (q: number, d: number) => {
        X.run[q] = R
        X.pos[q] = at - d / STREET.pitch
        X.dir[q] = 1
        X.aside[q] = 0
        X.pauseT[q] = 0
        X.place(q)
      }
      if (at - 2 / STREET.pitch < 0 || at + 0.5 / STREET.pitch > len - 1) continue
      const [a, b] = walkers
      if (what === 'short') put(a, 2)
      else if (what === 'on') put(a, 0.8)
      else {
        put(a, 1.8)
        put(b, -0.4)
        X.grp[a] = X.grp[b] = 1e6
      }
      life.update(f)
      if (what === 'short') assert.equal(X.hold[a], 1, 'no espera antes del sitio')
      else if (what === 'on') assert.equal(X.dir[a], -1, 'se queda encima del sitio')
      else {
        assert.equal(X.hold[a], 1)
        assert.equal(X.hold[b], 0, 'su acompañante lo deja en el sitio')
        X.grp[a] = X.grp[b] = -1
      }
      cases++
    }
  }
  assert.ok(cases >= 9, `${cases} casos`)
})

test('colegiales: mientras un grupo va a su camino, nadie más lo toma ni la fila da la vuelta a medias', () => {
  // Two guards no test reached (revision): pickRun's `toRun` (a file put on the walkway a group is crossing to)
  // and turnGroups' settingOff (a group half on its walkway turned: the ones still crossing reversed their way).
  type Inner = KidInner & {
    fileRuns: Int32Array
    fileRunStart: Int32Array
    pickRun(runs: Int32Array, starts: Int32Array, weighed: boolean, f: StreetFrame, minLen: number, maxDist: number, ahead: boolean): number
    queueTurn(id: number, by: number): void
    turnGroups(f: StreetFrame): void
  }
  let cases = 0
  for (const [station, seed] of [['tokyo', 1], ['nagoya', 2], ['ginza', 3], ['shinsekai', 1], ['kawasaki', 4], ['otsu', 3], ['naruto', 5]] as const) {
    const c = crossingAt(station, seed)
    if (!c) continue
    const { life, f, g, i } = c
    const X = life as unknown as Inner
    const R = X.toRun[i]
    // An eye over R's middle: within 20 u it is (nearly) the only walkway a file could take — but it is taken.
    const mid = spots.runStart[R] + (spots.runLength[R] >> 1)
    const at: StreetFrame = { ...f, eye: new THREE.Vector3(spots.x[mid], spots.y[mid] + 3, spots.z[mid]), eyeT: spots.t[mid], fwdX: undefined, fwdZ: undefined }
    for (let k = 0; k < 400; k++) assert.notEqual(X.pickRun(X.fileRuns, X.fileRunStart, true, at, SCHOOL.fileMin, 20, false), R)
    // The group turned at once (as its head would at an end): nobody's way changes while any is still on the step.
    const dirs = [...Array(life.cap).keys()].filter((q) => life.kindOf(q) && X.grp[q] === g).map((q) => [q, X.dir[q]])
    X.queueTurn(g, 0.1)
    X.turnGroups(f)
    for (const [q, d] of dirs) assert.equal(X.dir[q], d)
    cases++
  }
  assert.ok(cases >= 3, `${cases} casos`)
})

test('colegiales: una fila que vuelve a casa se para en el extremo como una fila — cada niño a SCHOOL.endGap del de delante, nunca amontonados', () => {
  // Revision: going home by the end nobody sees, the file reached it as a creeping cab brought it into view, and the
  // children stood heaped on one spot (0.00 / 0.09 u) 10 u from the eye for up to 2 s. Here the eye looks right at
  // that end, so the file can neither leave nor turn: it must stop there, in file.
  const X0 = (l: StreetLife) => l as unknown as KidInner
  let files = 0
  let closest = Infinity
  let stoppedAll = 0
  const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.1, 9000)
  for (const station of ['nagoya', 'tokyo', 'ginza'])
    for (let seed = 1; seed <= 4; seed++) {
      const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = X0(life)
      drive(life, 60, 0, station, () => {}, 7.6, undefined, 60, undefined, true)
      let g = -1
      for (let i = 0; i < life.cap && g < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'walk') g = X.grp[i]
      if (g < 0) continue
      const m: number[] = []
      for (let i = 0; i < life.cap; i++) if (life.isKid(i) && X.grp[i] === g) m.push(i)
      const run = X.run[m[0]]
      // Towards the nearer end: the eye looks at it from 9 u, square to the walkway.
      const len = spots.runLength[run]
      const toLo = X.pos[m[0]] < (len - 1) / 2
      const a = toLo ? spots.runStart[run] : spots.runStart[run] + len - 1
      const b2 = toLo ? a + 1 : a - 1
      for (const i of m) {
        X.home[i] = 1
        X.dir[i] = toLo ? -1 : 1
      }
      // An eye 9 u from the walkway's first spot, square to it, looking at it.
      const ex = spots.x[a] + (spots.x[a] - spots.x[b2]) * 0.5
      const ez = spots.z[a] + (spots.z[a] - spots.z[b2]) * 0.5
      const nx = -(spots.z[b2] - spots.z[a])
      const nz = spots.x[b2] - spots.x[a]
      const nl = Math.hypot(nx, nz)
      cam.position.set(ex + (nx / nl) * 9, spots.y[a] + 3, ez + (nz / nl) * 9)
      cam.lookAt(spots.x[a], spots.y[a] + 0.9, spots.z[a])
      cam.updateMatrixWorld()
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
      const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
      const f: StreetFrame = { dt: 1 / 60, eye: cam.position.clone(), eyeT: spots.t[a], urbanity: 0.6, frustum: fr, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night: 0, hour: 17.5 }
      // (A jump would reseed: the street's own last eye is moved there first.)
      ;(life as unknown as { lastEye: THREE.Vector3 }).lastEye.copy(f.eye)
      files++
      let still = 0
      for (let k = 0; k < 900; k++) {
        life.update(f)
        const alive = m.filter((i) => life.isKid(i) && X.grp[i] === g)
        if (alive.length < m.length) break
        for (let p = 0; p < alive.length; p++)
          for (let q = p + 1; q < alive.length; q++) {
            const A = life.positionOf(alive[p])
            const B = life.positionOf(alive[q])
            closest = Math.min(closest, Math.hypot(A.x - B.x, A.z - B.z))
          }
        if (k === 899 && alive.every((i) => (toLo ? X.pos[i] : len - 1 - X.pos[i]) <= (m.length - 1) * (SCHOOL.gap / STREET.pitch) + 1e-3)) still = 1
      }
      stoppedAll += still
    }
  assert.ok(files >= 8, `${files} filas`)
  assert.ok(closest >= SCHOOL.endGap - 0.02, `dos niños a ${closest.toFixed(2)} u al llegar al extremo`)
  assert.ok(stoppedAll >= files * 0.5, `${stoppedAll} de ${files} filas paradas en su extremo`)
})

test('colegiales: un camino no lo comparten nunca dos grupos de niños, fotograma a fotograma (la regla de una fila por camino)', () => {
  // The rule in pickRun (`if (taken) continue`) had no test: removed, all the street's tests stayed green. Two files
  // on one walkway meet head-on and walk through each other.
  type Inner = { run: Int32Array; grp: Int32Array; toRun: Int32Array }
  let frames = 0
  for (const [station, hour, kmh] of [['nagoya', 7.6, 30], ['tokyo', 15, 20], ['ginza', 8, 40], ['takayama', 8.2, 25], ['kawasaki', 16, 30]] as const)
    for (let seed = 1; seed <= 3; seed++) {
      for (const plan of [spots, stationPlan(true)]) {
        const life = new StreetLife(plan, makeSink(120), mulberry(seed), { life: true, kids: true })
        const X = life as unknown as Inner
        drive(life, 1800, kmh, station, () => {
          frames++
          const owner = new Map<number, number>()
          for (let i = 0; i < life.cap; i++) {
            if (!life.isKid(i) && !life.isTeacher(i)) continue
            for (const r of [X.run[i], X.toRun[i]]) {
              if (r < 0) continue
              const o = owner.get(r)
              assert.ok(o === undefined || o === X.grp[i], `el camino ${r} lo comparten los grupos ${o} y ${X.grp[i]}`)
              owner.set(r, X.grp[i])
            }
          }
        }, (k) => hour + k / 1200, undefined, -40, undefined, true)
      }
    }
  assert.ok(frames > 40000)
})

test('calle con vida: el lado del paso se pregunta al mundo como la plaza — un muro, un campo o la vía lo niegan; sin vida no se pregunta', () => {
  // A wall along side +1 at lateral 10.6, over a stretch past Nagoya: a spot of the 9.5 lane may not step out into
  // it, nor one of the 11.3 lane step in; elsewhere (nothing solid in the test world) the same lanes may.
  const { from, to, world } = wallWorld('nagoya', 80, 160, 10.6)
  const walled = planStreetSpots(track, world, worldStream('street-life'), { quiet: true })
  let denied = 0
  let allowed = 0
  for (let i = 0; i < walled.count; i++) {
    if (walled.side[i] !== 1 || walled.run[i] < 0) continue
    const lat = walled.lateral[i]
    const inside = walled.t[i] > from + 2 / L && walled.t[i] < to - 2 / L
    const nine = Math.abs(lat - 9.5) < 0.3
    const eleven = Math.abs(lat - 11.3) < 0.3
    if (inside && nine) {
      assert.equal(walled.aside[i] & ASIDE_OUT, 0, `fuera, contra el muro (lat ${lat.toFixed(2)})`)
      denied++
    }
    if (inside && eleven) {
      assert.equal(walled.aside[i] & ASIDE_IN, 0, `dentro, contra el muro (lat ${lat.toFixed(2)})`)
      denied++
    }
    if (!inside && (nine || eleven) && Math.abs(walled.t[i] - from) < 400 / L) allowed += (walled.aside[i] & (ASIDE_OUT | ASIDE_IN)) === (ASIDE_OUT | ASIDE_IN) ? 1 : 0
    // Never towards the line past the lanes' own minimum (the fence), never off a quiet path towards it.
    if (walled.aside[i] & ASIDE_IN) assert.ok(Math.abs(lat) - STREET_LIFE.sideStep >= STREET.innerMin - 1e-4 && !walled.quiet[i] || Math.abs(lat) > 9)
  }
  assert.ok(denied > 20 && allowed > 20, `${denied} negados, ${allowed} libres`)
  // Without life nobody steps aside, and the plan asks nothing more of the world than the published one did.
  const off = planStreetSpots(track, world, worldStream('street-life'), { quiet: false })
  assert.ok(off.aside.every((v) => v === 0))
})

test('calle con vida: ninguna calle de ciudad ni de autor queda más vacía que la publicada — 錦市場 es un mercado, no un pueblo', () => {
  const nishiki = STATIONS.findIndex((st) => st.id === 'nishiki')
  assert.ok(streetBustle(nishiki) >= 0.5, `Nishiki ${streetBustle(nishiki)}`)
  for (let s = 0; s < STATIONS.length; s++) if (!(STATIONS[s].id in STREET_BUSTLE_STATION)) assert.equal(streetBustle(s), STREET_BUSTLE[STATIONS[s].theme.district])
  // Every authored edge and every urban or mid station, the cab's approach (40 km/h from 200 u, 14 s, 13:00): people in
  // view with life (and children) against the published street (5d231f7) on its own plan, three seeds each.
  const world = { blocked: () => false, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }
  const pubSpots = PUBLISHED.planStreetSpots(track, world, worldStream('street-life'))
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
  const count = (f: StreetFrame, cap: number, sink: StreetSink, kindOf: (i: number) => string | null) => {
    let n = 0
    for (let i = 0; i < cap; i++) {
      const k = kindOf(i)
      if (!k || k === 'bike') continue
      const o = (sink.base + i) * 3
      sphere.center.set(sink.offsets[o], sink.offsets[o + 1] + 0.9, sink.offsets[o + 2])
      if (sphere.center.distanceTo(f.eye) < STREET.lodDistance && f.frustum!.intersectsSphere(sphere)) n++
    }
    return n
  }
  const thin: string[] = []
  for (let s = 0; s < STATIONS.length; s++) {
    const st = STATIONS[s]
    if (st.theme.tier === 'quiet' && !(ART021_STATIONS as readonly number[]).includes(s)) continue
    let now = 0
    let pub = 0
    for (const seed of [1, 2, 3]) {
      const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
      const ls = sinkOf(life)
      const ps = makeSink(120)
      const old = new PUBLISHED.StreetLife(pubSpots, ps, mulberry(seed))
      // The same frames for both: Game hands the published street the ambience's urbanity, the living one its bustle too.
      drive(life, 840, 40, st.id, (f) => {
        now += count(f, life.cap, ls, (i) => life.kindOf(i))
        old.update(f)
        pub += count(f, STREET.maxActive, ps, (i) => old.kindOf(i))
      }, 13, undefined, -200, streetBustle(s), true)
    }
    if (now < pub) thin.push(`${st.id} ${(now / 2520).toFixed(1)} < ${(pub / 2520).toFixed(1)}`)
  }
  assert.deepEqual(thin, [], 'más vacía que lo publicado')
})

test('calle con vida: donde no hay frente que preferir no se descarta la calle — Dōtonbori entero tras un muro no se queda con la mitad de la gente', () => {
  // Dōtonbori as the real world plans it: the first lane stands against something solid on both sides along the whole
  // approach, so no spot there is the street's front (0 of 327 in the browser). The life's front preference then has
  // nothing to prefer, and it must not pass over the spots that are left.
  const a = wallWorld('dotonbori', -330, 120, 7.9)
  const b = wallWorld('dotonbori', -330, 120, -7.9)
  // Behind the wall, houses: three 4 u cells in four solid (a fixed hash), so the zone keeps as few spots as the real
  // one (327, against the open test world's 1410).
  const line = new Map<string, { x: number; z: number }[]>()
  const p = new THREE.Vector3()
  for (let t = a.from; t < a.to; t += 1 / L) {
    track.pointAt(t, p)
    const key = `${Math.floor(p.x / 8)},${Math.floor(p.z / 8)}`
    if (!line.has(key)) line.set(key, [])
    line.get(key)!.push({ x: p.x, z: p.z })
  }
  // (The line's box, 24 u out: no house past it.)
  let lx0 = Infinity, lx1 = -Infinity, lz0 = Infinity, lz1 = -Infinity
  for (const list of line.values()) for (const w of list) {
    lx0 = Math.min(lx0, w.x - 24)
    lx1 = Math.max(lx1, w.x + 24)
    lz0 = Math.min(lz0, w.z - 24)
    lz1 = Math.max(lz1, w.z + 24)
  }
  const fromLine = (x: number, z: number) => {
    let d = Infinity
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) for (const w of line.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`) ?? []) d = Math.min(d, Math.hypot(x - w.x, z - w.z))
    return d
  }
  const house = (x: number, z: number) => {
    let h = Math.imul(Math.floor(x / 4), 374761393) ^ Math.imul(Math.floor(z / 4), 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    if (((h ^ (h >>> 16)) >>> 0) / 4294967296 >= 0.75) return false
    if (x < lx0 || x > lx1 || z < lz0 || z > lz1) return false
    const d = fromLine(x, z)
    return d > 8.6 && d < 24
  }
  const world = { ...a.world, blocked: (x: number, z: number, y: number, r: number) => a.world.blocked(x, z, y, r) || b.world.blocked(x, z, y, r) || house(x, z) }
  const walled = planStreetSpots(track, world, worldStream('street-life'))
  const pubSpots = PUBLISHED.planStreetSpots(track, world, worldStream('street-life'))
  const s = STATIONS.findIndex((st) => st.id === 'dotonbori')
  let inZone = 0
  let front = 0
  for (let i = 0; i < walled.count; i++) {
    const tt = walled.t[i]
    if (((tt - a.from) % 1 + 1) % 1 > ((a.to - a.from) % 1 + 1) % 1) continue
    inZone++
    front += walled.front[i]
  }
  assert.ok(inZone > 100 && front === 0, `tras el muro: ${front} de ${inZone} en el frente`)
  for (let bk = 0; bk < walled.buckets; bk++) {
    let any = 0
    for (let q = walled.bucketStart[bk]; q < walled.bucketStart[bk + 1]; q++) any |= walled.front[walled.bucketSpots[q]]
    assert.equal(walled.bucketFront[bk], any, `cubeta ${bk}`)
  }
  const sphere = new THREE.Sphere(new THREE.Vector3(), 1)
  const count = (f: StreetFrame, cap: number, sink: StreetSink, kindOf: (i: number) => string | null) => {
    let n = 0
    for (let i = 0; i < cap; i++) {
      const k = kindOf(i)
      if (!k || k === 'bike') continue
      const o = (sink.base + i) * 3
      sphere.center.set(sink.offsets[o], sink.offsets[o + 1] + 0.9, sink.offsets[o + 2])
      if (sphere.center.distanceTo(f.eye) < STREET.lodDistance && f.frustum!.intersectsSphere(sphere)) n++
    }
    return n
  }
  let now = 0
  let pub = 0
  let alive = 0
  let alivePub = 0
  for (const seed of [1, 2, 3]) {
    const life = new StreetLife(walled, makeSink(120), mulberry(seed), { life: true, kids: true })
    const ls = sinkOf(life)
    const ps = makeSink(120)
    const old = new PUBLISHED.StreetLife(pubSpots, ps, mulberry(seed))
    drive(life, 840, 40, 'dotonbori', (f) => {
      now += count(f, life.cap, ls, (i) => life.kindOf(i))
      old.update(f)
      pub += count(f, STREET.maxActive, ps, (i) => old.kindOf(i))
      alive += (life as unknown as { active: number }).active
      alivePub += (old as unknown as { active: number }).active
    }, 13, undefined, -200, streetBustle(s), true)
  }
  // Measured on this world: 0,92 of the published street with the front asked only where there is one, 0,79 without
  // (the browser's own Dōtonbori, 6 approaches each at 13:00: 8,6 in view against the published 8,0; 7,4 before).
  // What is left of the gap here is the cluster limit (STREET.clusterMax) on a street this sparse, not the preference.
  assert.ok(now >= 0.9 * pub, `a la vista: con vida ${(now / 2520).toFixed(1)} < publicada ${(pub / 2520).toFixed(1)} (vivos ${(alive / 2520).toFixed(0)} / ${(alivePub / 2520).toFixed(0)})`)
})

test('coste: un caminante con paso propio no busca fase libre cada fotograma (resolvePhases), y la calle no llama a Math.random', () => {
  const proto = StreetLife.prototype as unknown as { freePhase: (...a: number[]) => number }
  const orig = proto.freePhase
  let calls = 0
  proto.freePhase = function (this: unknown, ...a: number[]) {
    calls++
    return orig.apply(this, a)
  }
  // (Only the street's own: three's uuids draw it too, for every camera a test makes.)
  const random = Math.random
  let randoms = 0
  Math.random = () => {
    if (/streetLife/.test(new Error().stack ?? '')) randoms++
    return random()
  }
  try {
    const life = new StreetLife(spots, makeSink(120), mulberry(4), { life: true, kids: true })
    let frames = 0
    let jumps = 0
    const phase = new Int8Array(life.cap).fill(-9)
    drive(life, 3600, 60, 'tokyo', (_f, _n, w, k) => {
      if (k === 60) calls = 0
      if (k >= 60) frames++
      // A walker on its own gait keeps its phase: a new one made its feet jump 1–3 frames of the cycle.
      for (let i = 0; i < life.cap; i++) {
        const p = life.kindOf(i) === 'walk' && life.framesPerUnitOf(i) > 0 && !w.reseeded ? life.phaseOf(i) : -9
        if (p >= 0 && phase[i] >= 0 && p !== phase[i] && w.appeared === 0 && w.left === 0) jumps++
        phase[i] = p
      }
    }, 12, undefined, 60, STREET_BUSTLE.business, true)
    // Only the arrivals ask (a phase for a newcomer): ≈ 6 a frame before, with ~17 at times.
    assert.ok(calls / frames < 0.5, `${(calls / frames).toFixed(2)} búsquedas por fotograma`)
    assert.equal(jumps, 0, 'saltos de fase de un caminante con paso propio')
  } finally {
    proto.freePhase = orig
    Math.random = random
  }
  assert.equal(randoms, 0, 'la calle solo tira los dados que se le dan')
})

test('?npclife=off&kids=off es la calle publicada (5d231f7) al número: el mismo plan, las mismas escrituras y los mismos dados, fotograma a fotograma', () => {
  const world = { blocked: () => false, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }
  let rp = 0
  let rn = 0
  const a = worldStream('street-life')
  const b = worldStream('street-life')
  const pubPlan = PUBLISHED.planStreetSpots(track, world, () => (rp++, a()))
  const nowPlan = planStreetSpots(track, world, () => (rn++, b()), { quiet: false })
  assert.equal(rn, rp)
  for (const k of ['x', 'y', 'z', 't', 'side', 'lateral', 'run', 'bikes', 'runStart', 'runLength', 'bucketStart', 'bucketSpots', 'walkOnly'] as const) assert.deepEqual(nowPlan[k], pubPlan[k], k)
  assert.deepEqual(nowPlan.refused, pubPlan.refused)
  // Both streets driven by the same frames: cuts between stations, the cab forward and looking back, night, every hour.
  // (Only the street's own: three's uuids draw it too, for every camera a test makes.)
  const random = Math.random
  let randoms = 0
  Math.random = () => {
    if (/streetLife/.test(new Error().stack ?? '')) randoms++
    return random()
  }
  try {
    let cp = 0
    let cn = 0
    const ra = mulberry(7)
    const rb = mulberry(7)
    const ps = makeSink(120)
    const ns = makeSink(120)
    const old = new PUBLISHED.StreetLife(pubPlan, ps, () => (cp++, ra()))
    const now = new StreetLife(nowPlan, ns, () => (cn++, rb()))
    assert.equal(now.cap, STREET.maxActive)
    const cam = new THREE.PerspectiveCamera(55, 800 / 370, 0.1, 9000)
    const pt = new THREE.Vector3()
    const tg = new THREE.Vector3()
    let frames = 0
    const legs: [string, number, number, number, number][] = [
      ['nagoya', 40, 7.8, 0, 1],
      ['kamakura', 0, 12, 0, 1],
      ['yokohama', 60, 16.5, 0, -1],
      ['nishiki', 30, 21.5, 1, 1],
      ['susukino', 50, 2, 0.8, 1],
      ['tokyo', 20, 10.5, 0, 1],
    ]
    for (const [station, kmh, hour, night, look] of legs) {
      let t = markers[STATIONS.findIndex((st) => st.id === station)] - 150 / L
      for (let k = 0; k < 500; k++) {
        track.pointAt(t, pt)
        track.tangentAt(t, tg)
        cam.position.set(pt.x, pt.y + 3.15, pt.z)
        cam.lookAt(pt.x + tg.x * look, pt.y + 3.1, pt.z + tg.z * look)
        cam.updateMatrixWorld()
        const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
        const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2)
        const f: StreetFrame = { dt: 1 / 60, eye: cam.position.clone(), eyeT: t, urbanity: ambience.sample(((t % 1) + 1) % 1).urbanity, frustum: fr, rightX: right.x, rightZ: right.z, fwdX: -fwd.x, fwdZ: -fwd.z, night, hour: hour + k / 1200, bustle: 0.3 }
        const wp = old.update(f)
        const wn = now.update(f)
        assert.deepEqual({ ...wn }, { ...wp }, `${station} ${k}: escrituras`)
        assert.equal(cn, cp, `${station} ${k}: dados`)
        assert.ok(ns.offsets.every((v, i) => v === ps.offsets[i]) && ns.data.every((v, i) => v === ps.data[i]) && ns.misc.every((v, i) => v === ps.misc[i]), `${station} ${k}: búferes`)
        frames++
        t += (kmh / 3.6) * 0.32 * (1 / 60) / L
      }
    }
    assert.ok(frames === 3000 && cn > 3000, `${cn} dados en ${frames} fotogramas`)
  } finally {
    Math.random = random
  }
  assert.equal(randoms, 0)
})
