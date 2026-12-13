import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { STATIONS } from '../src/data/stations.ts'
import { worldStream } from '../src/game/Rng.ts'
import { PARCEL_CROSSINGS } from '../src/game/terrainArt.ts'
import {
  SCHOOL,
  STREET,
  STREET_LIFE,
  STREET_BUSTLE,
  STREET_QUIET,
  STREET_QUIET_STATION,
  quietNight,
  StreetLife,
  planStreetSpots,
  zoneOfT,
  type StreetFrame,
} from '../src/game/streetLife.ts'
import { CAB_OFFSET } from '../src/game/TrainConsist.ts'
import { L, drive, ground, makeSink, markers, mulberry, seenAt, sinkOf, spots, stationPlan, track, type KidInner } from './support/npcWorld.ts'

// ————————————————————————————————————————————————————————————————
// The second half of npcLife.test.ts (from the quiet zones on), on the same
// ring, test plan and drive (support/npcWorld.ts). One file ran 51 s and the
// whole battery waited on it: the two halves run side by side (AGENTS.md,
// «Personajes», regla 12 — the battery fits in a minute, and stays so).
// ————————————————————————————————————————————————————————————————

// ——— The quiet zones' path (STREET_QUIET): a few people, slowly, nearly nobody at night ———

/** A drive through a quiet zone: the most people alive at once, the walkers' paces, the children (eye in a quiet zone only). */
function quietDrive(station: string, hour: number, seed: number, frames = 2400, kids = true) {
  const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids })
  let maxAlive = 0
  let maxKids = 0
  let maxPace = 0
  let paceSum = 0
  let paceN = 0
  let quietSeen = 0
  drive(life, frames, 30, station, (f, _n, _w, k) => {
    if (k < 120) return
    const sp = life.spots
    if (!sp.bucketQuiet[Math.min(sp.buckets - 1, Math.floor((((f.eyeT % 1) + 1) % 1) * sp.buckets))]) return
    quietSeen++
    let alive = 0
    for (let i = 0; i < life.cap; i++) {
      const kind = life.kindOf(i)
      if (!kind || kind === 'bike') continue
      if (!life.isKid(i)) alive++
      if (kind === 'walk' && !life.pausedOf(i)) {
        const v = life.worldSpeedOf(i)
        maxPace = Math.max(maxPace, v)
        if (!life.isKid(i)) {
          paceSum += v
          paceN++
        }
      }
    }
    maxAlive = Math.max(maxAlive, alive)
    maxKids = Math.max(maxKids, life.kidCount)
  }, hour, undefined, -130, STREET_BUSTLE.shitamachi, true)
  return { maxAlive, maxKids, maxPace, meanPace: paceN ? paceSum / paceN : 0, quietSeen }
}

test('zonas tranquilas: poca gente, a paso de pueblo, nadie con prisa (ni los colegiales)', () => {
  // About a tenth of a city street's 120 slots.
  assert.ok(STREET_QUIET.slotsDay <= Math.round(STREET_LIFE.maxActive * 0.12), `${STREET_QUIET.slotsDay}`)
  for (const st of ['takayama', 'karuizawa', 'yoshino']) {
    const r = quietDrive(st, 13, 7)
    assert.ok(r.quietSeen > 300, `${st}: el ojo pasa por la zona tranquila (${r.quietSeen})`)
    // People (and the company a newcomer may bring): never more than the village's few.
    assert.ok(r.maxAlive <= STREET_QUIET.slotsDay + 2, `${st}: ${r.maxAlive} a la vez`)
    if (r.meanPace > 0) assert.ok(r.meanPace <= 1.15, `${st}: ${r.meanPace.toFixed(2)} u/s de media`)
    assert.ok(r.maxPace <= 1.2, `${st}: alguien a ${r.maxPace.toFixed(2)} u/s`)
  }
  // School time: one file (at most a short second one), at the village's pace.
  const k = quietDrive('takayama', 7.6, 11)
  assert.ok(k.maxKids <= STREET_QUIET.kids, `${k.maxKids} niños`)
  assert.ok(k.maxPace <= STREET_QUIET.kidSpeedMax + 0.05, `un colegial a ${k.maxPace.toFixed(2)} u/s`)
})

test('zonas tranquilas: de noche el pueblo está casi vacío (una o dos personas en todo el alcance)', () => {
  assert.ok(quietNight(21.5) && quietNight(3) && quietNight(5.2) && !quietNight(6) && !quietNight(19.5))
  for (const st of ['takayama', 'uji', 'shirakawa-go']) {
    const r = quietDrive(st, 21.5, 3)
    assert.ok(r.maxAlive <= STREET_QUIET.slotsNight, `${st}: ${r.maxAlive} de noche`)
    assert.equal(r.maxKids, 0)
  }
})

test('zonas tranquilas: la multitud de la ciudad no se derrama al pueblo vecino, y en el camino no se deja ninguna bici', () => {
  const life = new StreetLife(spots, makeSink(120), mulberry(21), { life: true, kids: false })
  // The spot a slot stands or walks at: the nearest one (a walker is between two spots of its walkway).
  const nearest = (x: number, z: number) => {
    let best = -1
    let bd = Infinity
    for (let s = 0; s < spots.count; s++) {
      const d = (spots.x[s] - x) ** 2 + (spots.z[s] - z) ** 2
      if (d < bd) {
        bd = d
        best = s
      }
    }
    return best
  }
  let quietPeople = 0
  let cityPeople = 0
  drive(life, 2400, 0, 'fukuoka', (_f, _n, _w, k) => {
    if (k < 1200 || k % 60) return
    for (let i = 0; i < life.cap; i++) {
      const kind = life.kindOf(i)
      if (!kind) continue
      const p = life.positionOf(i)
      if (spots.quiet[nearest(p.x, p.z)]) {
        quietPeople++
        assert.notEqual(kind, 'bike', 'una bici en el camino del pueblo')
      } else cityPeople++
    }
  }, 13, 1, -150, 1, true)
  assert.ok(cityPeople > 0)
  assert.ok(quietPeople <= cityPeople * 0.15, `${quietPeople} en el pueblo frente a ${cityPeople} en la ciudad`)
})

test('zonas tranquilas: tras los muros de la colina (石垣) no hay nadie — desde la cabina solo asomaría la cabeza; fuera de ellos el camino sigue', () => {
  // The hill's walls as Scenery stands them (±8.35, no corridor fence there) along Kiyomizu's zone, and the fence
  // everywhere else: the test world's only solids.
  const kz = STATIONS.findIndex((st) => st.id === 'kiyomizu')
  const cells = new Map<string, { x: number; z: number; r: number }[]>()
  const put = (x: number, z: number, r: number) => {
    const key = `${Math.floor(x / 4)},${Math.floor(z / 4)}`
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key)!.push({ x, z, r })
  }
  const p = new THREE.Vector3()
  const tg = new THREE.Vector3()
  const kyFence: [number, number][] = []
  for (let t = 0; t < 1; t += 0.5 / L) {
    track.pointAt(t, p)
    track.tangentAt(t, tg)
    tg.y = 0
    tg.normalize()
    const walled = zoneOfT(markers, t) === kz
    for (const side of [1, -1]) {
      const lat = walled ? STREET_QUIET.wallLateral : side > 0 ? 7.0 : 6.6
      put(p.x - tg.z * side * lat, p.z + tg.x * side * lat, walled ? 0.275 : 0.05)
      if (walled) kyFence.push([p.x - tg.z * side * (side > 0 ? 7.0 : 6.6), p.z + tg.x * side * (side > 0 ? 7.0 : 6.6)])
    }
  }
  const blocked = (x: number, z: number, _y: number, r: number) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) for (const w of cells.get(`${Math.floor(x / 4) + a},${Math.floor(z / 4) + b}`) ?? []) if (Math.hypot(x - w.x, z - w.z) < r + w.r) return true
    return false
  }
  const world = { blocked, crossings: PARCEL_CROSSINGS, boards: [], ground, lotMarks: true }
  // (`sight: false`: this asks where the quiet spots are, which the line of sight and its veil do not move — they
  // roll nothing and move no spot, «las filas van por donde la cabina las ve» holds that. Asked of these walls by
  // columns, the sight alone was 360 of this test's 365 s.)
  const life = planStreetSpots(track, world, worldStream('street-life'), { quiet: true, sight: false })
  const off = planStreetSpots(track, world, worldStream('street-life'), { quiet: false, sight: false })
  // Where the walls stand (Kiyomizu's zone, away from its ends) no quiet spot at all, on any lane; the path goes on
  // along the fence in the other quiet zones.
  const kzT = markers[kz]
  const count = (plan: ReturnType<typeof planStreetSpots>) => {
    let walled = 0
    let elsewhere = 0
    for (let i = 0; i < plan.count; i++) {
      if (!plan.quiet[i]) continue
      if (zoneOfT(markers, plan.t[i]) !== kz) elsewhere++
      // (The walls stop STREET.stationHalf from the station and at the zone's edges: well inside them.)
      else if (Math.abs((((plan.t[i] - kzT + 0.5) % 1) + 1) % 1 - 0.5) * L > 90) walled++
    }
    return { walled, elsewhere }
  }
  const walls = count(life)
  assert.equal(walls.walled, 0, `${walls.walled} plazas tras los muros`)
  assert.ok(walls.elsewhere > 100, `${walls.elsewhere} plazas de camino en las otras zonas tranquilas`)
  // The same ring with the fence where the walls were: Kiyomizu has its path (it is the walls that empty it).
  const fenceOnly = (x: number, z: number, _y: number, r: number) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) for (const w of cells.get(`${Math.floor(x / 4) + a},${Math.floor(z / 4) + b}`) ?? []) if (w.r < 0.2 && Math.hypot(x - w.x, z - w.z) < r + w.r) return true
    for (const [x0, z0] of kyFence) if (Math.hypot(x - x0, z - z0) < r + 0.05) return true
    return false
  }
  const open = count(planStreetSpots(track, { ...world, blocked: fenceOnly }, worldStream('street-life'), { quiet: true, sight: false }))
  assert.ok(open.walled > 10, `sin muros, ${open.walled} plazas en ese tramo`)
  // Without life the plan is the published one: no quiet zone at all.
  for (let i = 0; i < off.count; i++) assert.equal(off.quiet[i], 0)
  // Kiyomizu's tourists and Shirakawa-gō's neighbours: their own few, never a city's.
  for (const [id, q] of Object.entries(STREET_QUIET_STATION)) {
    assert.ok(STATIONS.some((st) => st.id === id))
    assert.ok(q.slotsDay <= Math.round(STREET_LIFE.maxActive * 0.2) && q.group <= STREET_LIFE.groupUrban * 1.5 && q.spreadMax <= 6, id)
  }
})

test('calle con vida: un adulto guarda STREET_LIFE.kidRoom de los niños que esperan — rodea por un lado validado, espera o se da la vuelta (nunca a menos de dos cuerpos)', () => {
  // Revision (Nara 15:00, Susukino 8:00): grown-ups walked through a waiting group, 0.0–0.6 u from a child seen.
  let close = 0
  let pairs = 0
  for (const [station, hour] of [['nara', 15], ['susukino', 8], ['tokyo', 7.5], ['nagoya', 8], ['ginza', 15.5]] as const)
    for (let seed = 1; seed <= 3; seed++)
      for (const plan of [spots, stationPlan(true)]) {
        const life = new StreetLife(plan, makeSink(120), mulberry(seed), { life: true, kids: true })
        const sink = sinkOf(life)
        drive(life, 1800, 0, station, (f) => {
          for (let i = 0; i < life.cap; i++) {
            if (!life.isKid(i) || life.isTeacher(i) || life.kindOf(i) !== 'stand') continue
            const p = life.positionOf(i)
            const px = p.x
            const pz = p.z
            if (!seenAt(f, px, sink.offsets[(sink.base + i) * 3 + 1], pz)) continue
            for (let j = 0; j < life.cap; j++) {
              const k = life.kindOf(j)
              if (!k || k === 'bike' || life.isKid(j)) continue
              const q = life.positionOf(j)
              const d = Math.hypot(q.x - px, q.z - pz)
              if (d < 3) pairs++
              if (d < 2 * 0.45) close++
            }
          }
        }, hour, undefined, CAB_OFFSET, undefined, true)
      }
  assert.ok(pairs > 500, `${pairs} adultos a menos de 3 u de un niño que espera`)
  assert.equal(close, 0, `${close} fotogramas de un adulto a menos de 0,9 u de un niño a la vista`)
})

test('vida: nadie a la vista se queda como un poste — un adulto parado se balancea (MODE_IDLE) o mira alternando, y ningún niño pasa 8 s igual', () => {
  // Revision: standers drawn in a fixed pose (mode 3) held one frame for 20–60 s; a file going home stood still
  // in line 30 s at Takayama 9:33; adults waiting behind a file froze mid-stride.
  type Snap = { x: number; z: number; m: number; fr: number; fl: number; t: number }
  let worstAdult = 0
  let worstKid = 0
  let idle = 0
  let looks = 0
  for (const [station, hour] of [['takayama', 9.2], ['karuizawa', 13], ['yokohama', 13], ['nara', 15], ['tokyo', 7.5], ['nagoya', 9.2], ['ginza', 17.2], ['kamakura', 9.2]] as const)
    for (let seed = 1; seed <= 2; seed++)
      for (const plan of [spots, stationPlan(true)]) {
      const life = new StreetLife(plan, makeSink(120), mulberry(seed), { life: true, kids: true })
      const sink = sinkOf(life)
      const last = new Map<number, Snap>()
      let t = 0
      drive(life, 2400, 0, station, (f, _n, w) => {
        t += f.dt
        if (w.reseeded) last.clear()
        for (let i = 0; i < life.cap; i++) {
          const k = life.kindOf(i)
          const b = (sink.base + i) * 3
          const p = life.positionOf(i)
          const px = p.x
          const pz = p.z
          if (!k || k === 'bike' || !seenAt(f, px, sink.offsets[b + 1], pz)) {
            last.delete(i)
            continue
          }
          const m = sink.data[b + 1]
          // MODE_IDLE is the shader's own sway (two frames at 1.7 Hz): never a post.
          if (m === 0) {
            idle++
            last.delete(i)
            continue
          }
          if (m === 3 && k === 'stand') looks++
          const s: Snap = { x: px, z: pz, m, fr: sink.data[b + 2], fl: Math.sign(sink.misc[(sink.base + i) * 2 + 1]), t }
          const q = last.get(i)
          if (q && q.m === s.m && q.fr === s.fr && q.fl === s.fl && Math.hypot(q.x - s.x, q.z - s.z) < 0.02) {
            if (life.isKid(i)) worstKid = Math.max(worstKid, t - q.t)
            else worstAdult = Math.max(worstAdult, t - q.t)
          } else last.set(i, s)
        }
      }, (k) => hour + k / 216000, undefined, CAB_OFFSET, undefined, true)
      }
  assert.ok(idle > 10000 && looks > 1000, `${idle} de pie balanceándose, ${looks} mirando`)
  assert.ok(worstAdult <= 4, `un adulto a la vista ${worstAdult.toFixed(1)} s igual`)
  assert.ok(worstKid <= 8, `un niño a la vista ${worstKid.toFixed(1)} s igual`)
})

test('colegiales: una fila que vuelve a casa y no puede irse (los dos extremos a la vista) no se queda en fila como un poste — espera viva, como un grupo (SCHOOL.homeWait)', () => {
  // Revision (Takayama 9:33): a file going home stopped in line at the end of its walkway, still seen, and stood
  // there 30 s on one frame. Here every end is seen (a frustum that holds everything): it can never walk off.
  type Inner = KidInner & { home: Uint8Array; rest: Uint8Array; exc: Uint8Array }
  const all = new THREE.Frustum()
  for (let q = 0; q < 6; q++) all.planes[q].set(new THREE.Vector3(q % 3 === 0 ? 1 : 0, q % 3 === 1 ? 1 : 0, q % 3 === 2 ? 1 : 0).multiplyScalar(q < 3 ? 1 : -1), 1e7)
  let cases = 0
  let rested = 0
  let worst = 0
  // Rested at an end it cannot walk off, it waits there on (restOver renews its wait while the end is seen): it never
  // walks back and forth to it again (revision: without that, the test stayed green).
  const restedOnce = new Set<number>()
  let walkedAgain = 0
  for (const [station, seed] of [['nagoya', 1], ['nagoya', 2], ['ginza', 1], ['tokyo', 2], ['yokohama', 3], ['kawasaki', 1]] as const) {
    restedOnce.clear()
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as Inner
    let f0: StreetFrame | null = null
    drive(life, 120, 0, station, (_f, next) => {
      f0 = next
    }, 8, undefined, CAB_OFFSET, undefined, true)
    const reach = STREET.lodDistance + STREET.frustumPad - 5
    const f: StreetFrame = { ...f0!, frustum: all, hour: 9.4 }
    // A file walking its walkway, both ends within reach of the eye (so both seen), not an outing.
    let g = -1
    for (let i = 0; i < life.cap && g < 0; i++) {
      if (!life.isKid(i) || life.kindOf(i) !== 'walk' || X.toRun[i] >= 0 || X.exc[i]) continue
      const r = X.run[i]
      const a = spots.runStart[r]
      const b = a + spots.runLength[r] - 1
      if (Math.hypot(spots.x[a] - f.eye.x, spots.z[a] - f.eye.z) < reach && Math.hypot(spots.x[b] - f.eye.x, spots.z[b] - f.eye.z) < reach) g = X.grp[i]
    }
    if (g < 0) continue
    const m = [...Array(life.cap).keys()].filter((q) => life.kindOf(q) && X.grp[q] === g)
    for (const q of m) X.home[q] = 1
    const at = new Map<number, { x: number; z: number; fl: number; t: number }>()
    let t = 0
    let moved = 0
    let gone = false
    for (let k = 0; k < 60 * 70 && !gone; k++) {
      life.update(f)
      t += f.dt
      for (const q of m) {
        if (!life.kindOf(q) || X.grp[q] !== g) {
          gone = true
          break
        }
        if (X.rest[q]) {
          rested++
          restedOnce.add(q)
        } else if (restedOnce.has(q) && life.kindOf(q) === 'walk') walkedAgain++
        // Its place and the way it faces (a turn to a friend, a step and back): the sway alone is not alive.
        const p = life.positionOf(q)
        const fl = Math.sign(sinkOf(life).misc[(sinkOf(life).base + q) * 2 + 1]) * (1 + sinkOf(life).data[(sinkOf(life).base + q) * 3 + 1])
        const e = at.get(q)
        if (!e || Math.hypot(e.x - p.x, e.z - p.z) >= 0.02 || e.fl !== fl) {
          at.set(q, { x: p.x, z: p.z, fl, t })
          moved = t
        }
      }
      worst = Math.max(worst, t - moved)
    }
    assert.ok(!gone, 'nadie se va a la vista')
    cases++
  }
  assert.ok(cases >= 3, `${cases} casos`)
  assert.ok(rested > 0, 'la fila espera viva en el extremo')
  assert.ok(worst <= 10, `la fila ${worst.toFixed(1)} s sin que nadie se mueva`)
  assert.equal(walkedAgain, 0, `${walkedAgain} fotogramas de un niño que, tras esperar en el extremo a la vista, echa a andar otra vez`)
})

test('colegiales: la vuelta a casa al acabar la hora respeta SCHOOL.turnAgain — una fila que acaba de dar media vuelta sigue hasta su extremo, no vuelve a girar', () => {
  // Revision (9:15): fileDepartures turned a file round for home 1.6 s after its last half-turn (turnGroup ignored turnAgain).
  type Inner = KidInner & { home: Uint8Array; exc: Uint8Array; turnedT: Float32Array }
  let deferred = 0
  let flipped = 0
  let homed = 0
  for (const station of ['nagoya', 'ginza', 'tokyo', 'yokohama', 'kawasaki', 'shinsekai'])
    for (let seed = 1; seed <= 3; seed++)
      for (const back of [false, true]) {
        // The same street twice (the same dice): as it walks, and as if the file had just turned round. Whichever way
        // home is, in one of the two the file walks away from it.
        const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
        const X = life as unknown as Inner
        let f0: StreetFrame | null = null
        drive(life, 120, 0, station, (_f, next) => {
          f0 = next
        }, 8.5, undefined, CAB_OFFSET, undefined, true)
        let g = -1
        for (let i = 0; i < life.cap && g < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'walk' && X.toRun[i] < 0 && !X.exc[i] && !X.home[i]) g = X.grp[i]
        if (g < 0) continue
        const m = [...Array(life.cap).keys()].filter((q) => life.kindOf(q) && X.grp[q] === g)
        // A view that sees everything on the side of the walkway's high end from the middle of the file: its low end
        // is the one nobody sees, where it goes home.
        const r = X.run[m[0]]
        const a = spots.runStart[r]
        const b = a + spots.runLength[r] - 1
        const n = new THREE.Vector3(spots.x[b] - spots.x[a], 0, spots.z[b] - spots.z[a]).normalize()
        let cx = 0
        let cz = 0
        for (const q of m) {
          cx += life.positionOf(q).x / m.length
          cz += life.positionOf(q).z / m.length
        }
        const view = new THREE.Frustum()
        for (let q = 0; q < 6; q++) view.planes[q].set(new THREE.Vector3(q % 3 === 0 ? 1 : 0, q % 3 === 1 ? 1 : 0, q % 3 === 2 ? 1 : 0).multiplyScalar(q < 3 ? 1 : -1), 1e7)
        view.planes[0].set(n, -(n.x * cx + n.z * cz) + 0.5)
        for (const q of m) {
          X.turnedT[q] = 1
          if (back) X.dir[q] = -X.dir[q] as -1 | 1
        }
        const d0 = X.dir[m[0]]
        life.update({ ...f0!, frustum: view, hour: 9.4 })
        if (!life.kindOf(m[0])) continue
        if (X.dir[m[0]] !== d0) flipped++
        else if (X.home[m[0]]) homed++
        else deferred++
      }
  assert.ok(deferred >= 5 && homed >= 5, `${deferred} filas siguen hasta el extremo, ${homed} se van ya a casa`)
  assert.equal(flipped, 0, `${flipped} filas dan media vuelta a 1 s de la anterior`)
})

test('calle con vida: los niños tampoco se acercan a un adulto — una fila que llegaría a menos de STREET_LIFE.kidRoom espera (o da la vuelta) y el paso de un niño que espera no lo pisa', () => {
  // Revision (barrido de 1,3 M fotogramas): with the adults kept off, 1.896 frames remained, down to 0.64 u — a file
  // walking up to a grown-up waiting at the side (Kamakura), a file resting by a stander (Susukino), a waiting
  // child's step aside ending next to one (Otaru). Every child, walking or waiting, against every grown-up.
  let close = 0
  let pairs = 0
  let worst = Infinity
  for (const [station, kmh, from, hour, seed] of [
    ['susukino', 30, -150, 14.9, 2],
    ['susukino', 30, -150, 7.3, 2],
    ['kamakura', 30, -150, 7.3, 1],
    ['otaru', 0, CAB_OFFSET, 7.3, 2],
    ['nara', 0, CAB_OFFSET, 15, 1],
  ] as const) {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const sink = sinkOf(life)
    drive(life, 3600, kmh, station, (f) => {
      for (let i = 0; i < life.cap; i++) {
        const k = life.kindOf(i)
        if (!k || !life.isKid(i) || life.isTeacher(i)) continue
        const p = life.positionOf(i)
        if (!seenAt(f, p.x, sink.offsets[(sink.base + i) * 3 + 1], p.z)) continue
        for (let j = 0; j < life.cap; j++) {
          const kj = life.kindOf(j)
          if (!kj || kj === 'bike' || life.isKid(j)) continue
          const q = life.positionOf(j)
          const d = Math.hypot(q.x - p.x, q.z - p.z)
          if (d < 3) pairs++
          worst = Math.min(worst, d)
          if (d < 2 * STREET.bodyR) close++
        }
      }
    }, (k) => hour + k / 1200, undefined, from, undefined, true)
  }
  assert.ok(pairs > 300, `${pairs} adultos a menos de 3 u de un niño a la vista`)
  assert.equal(close, 0, `${close} fotogramas de un adulto a menos de ${2 * STREET.bodyR} u de un niño a la vista (mínimo ${worst.toFixed(2)} u)`)
})

test('calle con vida: una plaza que deja un niño de vuelta a casa no se la lleva un adulto — release olvida la vuelta a casa', () => {
  // Revision: release() kept `home`; a grown-up that took the slot stood at the end of its walkway on one frame of its
  // stride, 25.8 s in view (Susukino 17:05), as if it were a child of a file going home.
  type Inner = KidInner & { release(i: number): void }
  const life = new StreetLife(spots, makeSink(120), mulberry(2), { life: true, kids: true })
  const X = life as unknown as Inner
  drive(life, 600, 0, 'nagoya', () => {}, 8, undefined, CAB_OFFSET, undefined, true)
  let k = -1
  for (let i = 0; i < life.cap && k < 0; i++) if (life.isKid(i) && life.kindOf(i) === 'walk') k = i
  assert.ok(k >= 0, 'un niño andando')
  X.home[k] = 1
  X.release(k)
  assert.equal(X.home[k], 0, 'la plaza libre no vuelve a casa')
})

test('calle con vida: quien anda y no avanza se balancea (MODE_IDLE), no se queda en un fotograma de la zancada; y un adulto que espera más de kidHoldMax se da la vuelta (salvo apartado ante una fila que pasa, o encajonado entre niños)', () => {
  type Inner = KidInner & { speed: Float32Array; holdT: Float32Array; holdOver(f: StreetFrame): void; pauseT: Float32Array }
  const life = new StreetLife(spots, makeSink(120), mulberry(4), { life: true, kids: true })
  const X = life as unknown as Inner
  const sink = sinkOf(life)
  let f0: StreetFrame | null = null
  drive(life, 300, 0, 'yokohama', (_f, next) => (f0 = next), 13, undefined, CAB_OFFSET, undefined, true)
  // Revision (Koyasan, Tokyo 8:00): walkers with nowhere to go stood 7–15 s on one frame of their stride.
  let checked = 0
  for (let i = 0; i < life.cap && checked < 4; i++) {
    if (life.kindOf(i) !== 'walk' || life.isKid(i) || X.hold[i] || X.pauseT[i] > 0 || X.grp[i] >= 0) continue
    X.speed[i] = 0
    life.update(f0!)
    if (life.kindOf(i) !== 'walk' || X.hold[i] || X.pauseT[i] > 0) continue
    assert.equal(sink.data[(sink.base + i) * 3 + 1], 0, 'un caminante parado está de pie, balanceándose')
    checked++
  }
  assert.ok(checked >= 2, `${checked} caminantes comprobados`)
  // holdOver: past STREET_LIFE.kidHoldMax a waiting walker (alone) turns back, and its count starts again.
  let turned = 0
  for (let i = 0; i < life.cap && turned < 3; i++) {
    if (life.kindOf(i) !== 'walk' || life.isKid(i) || X.grp[i] >= 0) continue
    const d = X.dir[i]
    X.hold[i] = 1
    X.holdT[i] = STREET_LIFE.kidHoldMax
    X.holdOver({ ...f0!, dt: 0.05 })
    assert.equal(X.dir[i], -d, 'se da la vuelta')
    assert.equal(X.holdT[i], 0)
    X.hold[i] = 0
    turned++
  }
  assert.ok(turned >= 2, `${turned} adultos`)
  // …but not one stepped aside for a file going by (it waits the file out facing its way: revision, Fukuoka 7:30, a
  // file of five held one 12 s and it turned three times), nor one boxed in by children (turning would hold it again
  // at once: out of view it goes, in view it waits — revision, Kamakura 15:00, 35 s of turns on one spot).
  type Box = Inner & { kidHold: Uint8Array; rest: Uint8Array; crossWait: Uint8Array; teacher: Uint8Array; wx: Float32Array; wz: Float32Array; kidScratch: Int32Array; kidN: number; runPoint(run: number, p: number): void; qx: number; qz: number }
  const B = life as unknown as Box
  let adult = -1
  let child = -1
  for (let i = 0; i < life.cap; i++) {
    if (life.kindOf(i) !== 'walk' || life.isKid(i) || B.grp[i] >= 0) continue
    if (adult < 0) adult = i
    else if (child < 0) child = i
  }
  assert.ok(adult >= 0 && child >= 0)
  // The second walker made a child of a file on the move.
  B.kid[child] = 1
  B.teacher[child] = 0
  B.rest[child] = 0
  B.crossWait[child] = 0
  B.speed[child] = 1
  const i = adult
  const wait = (kidHold: number, aside: number) => {
    B.hold[i] = 1
    B.kidHold[i] = kidHold
    B.aside[i] = aside
    B.holdT[i] = STREET_LIFE.kidHoldMax
  }
  // Stepped aside, a child going by within sideNear.
  B.kidN = 0
  wait(0, STREET_LIFE.sideStep)
  B.wx[child] = B.wx[i] + 1
  B.wz[child] = B.wz[i]
  let d = B.dir[i]
  B.holdOver({ ...f0!, dt: 0.05 })
  assert.equal(B.dir[i], d, 'apartado mientras pasa una fila, no se da la vuelta')
  assert.equal(B.holdT[i], 0)
  // Boxed: a child right where its step back would take it (makeWay's list of children: kidScratch).
  wait(1, 0)
  B.runPoint(B.run[i], B.pos[i] - B.dir[i] * Math.max(B.speed[i], 0.5 / STREET.pitch) * 0.25)
  B.wx[child] = B.qx
  B.wz[child] = B.qz
  B.kidScratch[0] = child
  B.kidN = 1
  d = B.dir[i]
  B.holdOver({ ...f0!, dt: 0.05 })
  assert.ok(life.kindOf(i) === null || (B.dir[i] === d && B.holdT[i] === 0), 'encajonado entre niños no da vueltas en el sitio')
})

test('colegiales: el paso de un niño que espera (mill) nunca acaba más cerca de un adulto que STREET_LIFE.kidRoom — ni el de ida ni el de vuelta, aunque el adulto llegue mientras', () => {
  // Revision (escéptico): the guard in mill() could be removed and every test passed; the sweep then showed 1.075
  // frames of an adult within 0.9 u of a waiting child in view. Here every step of a waiting child is watched against
  // every grown-up: one that ends within kidRoom of an adult it was farther from is one too many.
  type Inner = KidInner & { millState: Uint8Array }
  let steps = 0
  let nearSteps = 0
  let bad = 0
  let worst = Infinity
  for (const station of ['nagoya', 'yokohama', 'kamakura', 'tokyo', 'susukino'])
    for (const [kmh, from] of [[0, CAB_OFFSET], [30, -150]] as const)
      for (let seed = 1; seed <= 3; seed++) {
        const life = new StreetLife(stationPlan(false), makeSink(120), mulberry(seed), { life: true, kids: true })
        const X = life as unknown as Inner
        const px = new Float32Array(life.cap)
        const pz = new Float32Array(life.cap)
        const had = new Uint8Array(life.cap)
        drive(life, 1800, kmh, station, () => {
          for (let i = 0; i < life.cap; i++) {
            const k = life.kindOf(i)
            if (k !== 'stand' || !life.isKid(i)) {
              had[i] = 0
              continue
            }
            const p = life.positionOf(i)
            const moved = had[i] === 1 && Math.hypot(p.x - px[i], p.z - pz[i]) > 1e-5
            if (moved && (X.millState[i] === 1 || X.millState[i] === 2 || X.millState[i] === 0 || X.millState[i] === 4)) {
              steps++
              for (let j = 0; j < life.cap; j++) {
                const kj = life.kindOf(j)
                if (!kj || kj === 'bike' || life.isKid(j)) continue
                const q = life.positionOf(j)
                const d = Math.hypot(q.x - p.x, q.z - p.z)
                const d0 = Math.hypot(q.x - px[i], q.z - pz[i])
                if (d < STREET_LIFE.sideNear) nearSteps++
                if (d < STREET_LIFE.kidRoom && d < d0 - 1e-6) {
                  bad++
                  worst = Math.min(worst, d)
                }
              }
            }
            px[i] = p.x
            pz[i] = p.z
            had[i] = 1
          }
        }, (k) => 7.5 + k / 1200, undefined, from, undefined, true)
      }
  assert.ok(steps > 2000 && nearSteps > 50, `${steps} pasos de niños que esperan, ${nearSteps} con un adulto a menos de ${STREET_LIFE.sideNear} u`)
  assert.equal(bad, 0, `${bad} pasos que acaban a menos de ${STREET_LIFE.kidRoom} u de un adulto (mínimo ${worst.toFixed(2)} u)`)
})

test('colegiales: el paso de un niño que espera, pedido a mano — no se elige a menos de kidRoom de un adulto (millRoom), y el forzado (millForce) nunca va hacia uno', () => {
  // The sweep above watches the steps as they end; mid-step a guard turns the child back, so the two choices that
  // pick a step were left untested (revision: removing either kept every test green). Asked of mill() itself.
  type Inner = KidInner & {
    millState: Uint8Array
    millStill: Float32Array
    millTo: Float32Array
    millAside: Float32Array
    idleT: Float32Array
    wx: Float32Array
    wz: Float32Array
    qx: number
    qz: number
    place(i: number): void
    mill(i: number, f: StreetFrame): void
    millRoom(i: number, x: number, z: number): boolean
    release(i: number): void
    runPoint(run: number, p: number): void
    stepAside(run: number, p: number, a: number): void
  }
  let cases = 0
  let forced = 0
  for (const station of ['tokyo', 'nagoya', 'ginza', 'yokohama'])
    for (let seed = 1; seed <= 3; seed++) {
      const life = new StreetLife(stationPlan(false), makeSink(120), mulberry(seed), { life: true, kids: true })
      const X = life as unknown as Inner
      let f0: StreetFrame | null = null
      drive(life, 30, 0, station, (_f, next) => (f0 = next), 7.5, undefined, CAB_OFFSET, undefined, true)
      let i = -1
      for (let q = 0; q < life.cap && i < 0; q++) if (life.isKid(q) && life.kindOf(q) === 'stand' && X.millState[q] === 0) i = q
      let j = -1
      for (let q = 0; q < life.cap; q++) if (life.kindOf(q) && !life.isKid(q) && !life.isTeacher(q) && life.kindOf(q) !== 'bike') {
        if (j < 0) j = q
        else X.release(q)
      }
      if (i < 0 || j < 0) continue
      // millRoom: a grown-up 0.8 u off (more than a child's SCHOOL.gap·millRoom, less than kidRoom) is too near;
      // 3 u off, not. (Somewhere nobody else is: 60 u off the child.)
      const x = X.wx[i] + 60
      const z = X.wz[i]
      X.wx[j] = x + 0.8
      X.wz[j] = z
      assert.ok(!X.millRoom(i, x, z), 'un paso a 0,8 u de un adulto')
      X.wx[j] = x + 3
      assert.ok(X.millRoom(i, x, z))
      cases++
      // Forced (still past SCHOOL.millForce), a grown-up 2 u off along its stretch: every step it picks keeps its
      // distance or opens it.
      X.runPoint(X.run[i], X.millHome[i] + 2 / STREET.pitch)
      X.wx[j] = X.qx
      X.wz[j] = X.qz
      for (let k = 0; k < 200; k++) {
        X.millState[i] = 0
        X.pos[i] = X.millHome[i]
        X.aside[i] = 0
        X.place(i)
        X.waitT[i] = 5
        X.idleT[i] = 0
        X.millStill[i] = SCHOOL.millForce + 1
        X.mill(i, { ...f0!, dt: 0.001 })
        if (X.millState[i] !== 1) continue
        X.runPoint(X.run[i], X.millTo[i])
        if (X.millAside[i] !== 0) X.stepAside(X.run[i], X.millTo[i], X.millAside[i])
        const d = Math.hypot(X.qx - X.wx[j], X.qz - X.wz[j])
        const d0 = Math.hypot(X.wx[i] - X.wx[j], X.wz[i] - X.wz[j])
        assert.ok(d >= d0 - 1e-6, `paso forzado hacia el adulto: ${d0.toFixed(2)} → ${d.toFixed(2)} u`)
        forced++
      }
    }
  assert.ok(cases >= 6 && forced > 200, `${cases} casos, ${forced} pasos forzados`)
})

test('colegiales: a un adulto que espera apartado, un niño lo pasa a STREET_LIFE.passRoom; a uno en su línea no se le acerca a menos de kidRoom', () => {
  // adultCloser asked directly: passRoom (two bodies and a hand) is less than kidRoom, so between the two the answer
  // depends on whether the grown-up waits stepped off the line (revision: a file turned back 1 u from one that had
  // stepped aside to let it by, Nara 17:57).
  type Inner = KidInner & { hold: Uint8Array; speed: Float32Array; wx: Float32Array; wz: Float32Array; adultCloser(i: number, x: number, z: number): boolean }
  assert.ok(STREET_LIFE.passRoom < STREET_LIFE.kidRoom)
  const life = new StreetLife(stationPlan(false), makeSink(120), mulberry(1), { life: true, kids: true })
  const X = life as unknown as Inner
  drive(life, 30, 0, 'tokyo', () => {}, 7.5, undefined, CAB_OFFSET, undefined, true)
  let i = -1
  let j = -1
  for (let q = 0; q < life.cap; q++) {
    if (i < 0 && life.isKid(q)) i = q
    if (j < 0 && life.kindOf(q) === 'walk' && !life.isKid(q) && !life.isTeacher(q) && X.grp[q] < 0) j = q
  }
  assert.ok(i >= 0 && j >= 0)
  // The child 3 u off; the step it asks about ends (passRoom + kidRoom) / 2 from the grown-up.
  const d = (STREET_LIFE.passRoom + STREET_LIFE.kidRoom) / 2
  const x = X.wx[j] + d
  const z = X.wz[j]
  X.wx[i] = X.wx[j] + 3
  X.wz[i] = z
  X.hold[j] = 0
  X.aside[j] = 0
  assert.ok(X.adultCloser(i, x, z), `en su línea: ${d.toFixed(3)} u es demasiado cerca`)
  X.hold[j] = 1
  X.aside[j] = STREET_LIFE.sideStep
  assert.ok(!X.adultCloser(i, x, z), `apartado esperándolos: a ${d.toFixed(3)} u se le pasa`)
})

test('calle con vida: un adulto no da un paso que lo acerque a un niño a menos de kidRoom, pero alejarse de uno siempre puede (kidCloser, pedido a mano)', () => {
  // Revision (escéptico): kidCloser answering «nearer» for any child within kidRoom, without comparing with where the
  // grown-up stands now, kept every test green. Asked directly: one step toward the child, one away.
  type Inner = KidInner & {
    kidScratch: Int32Array
    kidN: number
    qx: number
    qz: number
    runPoint(run: number, p: number): void
    kidCloser(i: number, run: number, p: number, aside: number, p0: number, a0: number): boolean
  }
  const life = new StreetLife(stationPlan(false), makeSink(120), mulberry(1), { life: true, kids: true })
  const X = life as unknown as Inner
  drive(life, 30, 0, 'tokyo', () => {}, 7.5, undefined, CAB_OFFSET, undefined, true)
  let i = -1
  let c = -1
  for (let q = 0; q < life.cap; q++) {
    if (c < 0 && life.isKid(q) && !life.isTeacher(q)) c = q
    if (i < 0 && life.kindOf(q) === 'walk' && !life.isKid(q) && !life.isTeacher(q) && X.grp[q] < 0) i = q
  }
  assert.ok(i >= 0 && c >= 0)
  const run = X.run[i]
  const len = spotsLength(run)
  const p0 = len / 2
  const at = (p: number) => {
    X.runPoint(run, p)
    return [X.qx, X.qz] as const
  }
  // The child 0.3 u behind the grown-up along its walkway (nobody else asked: kidScratch holds only it).
  const back = 0.3 / STREET.pitch
  const [cx, cz] = at(p0 - back)
  X.wx[c] = cx
  X.wz[c] = cz
  X.kidScratch[0] = c
  X.kidN = 1
  const dist = (p: number) => Math.hypot(at(p)[0] - cx, at(p)[1] - cz)
  const away = p0 + back
  const toward = p0 - back / 2
  assert.ok(dist(away) < STREET_LIFE.kidRoom && dist(away) > dist(p0), `alejarse: ${dist(p0).toFixed(2)} → ${dist(away).toFixed(2)} u`)
  assert.ok(!X.kidCloser(i, run, away, 0, p0, 0), 'alejarse de un niño a menos de kidRoom tiene que poder')
  assert.ok(dist(toward) < dist(p0))
  assert.ok(X.kidCloser(i, run, toward, 0, p0, 0), 'acercarse a un niño a menos de kidRoom, no')
  function spotsLength(r: number): number {
    return (stationPlan(false) as unknown as { runLength: Int32Array }).runLength[r]
  }
})

test('calle con vida: un adulto encajonado entre dos grupos que esperan no da vueltas en el sitio — espera apartado (vivo); nadie retenido más de 8 s a la vista (que el grupo pase al adulto apartado lo pide setOff, más abajo)', () => {
  // Revision (escéptico, Kamakura 15:00 en movimiento, semilla 4): an adult stepped aside between two waiting groups
  // turned on one spot every kidHoldMax s for 35 s, seen at 46 u, and neither group could set off past it. The same
  // runs as the sweep that found it (the open test world: no veil), every adult held in view timed.
  let worst = 0
  let where = ''
  let groupsOff = 0
  for (const [station, kmh, from, hour, seed] of [
    ['kamakura', 30, -150, 15, 4],
    ['kamakura', 30, -150, 8, 3],
    ['kamakura', 0, CAB_OFFSET, 15, 4],
    ['yokohama', 0, CAB_OFFSET, 8, 3],
    ['nara', 30, -150, 15, 4],
    ['susukino', 30, -150, 7.5, 3],
  ] as const) {
    const life = new StreetLife(spots, makeSink(120), mulberry(seed), { life: true, kids: true })
    const X = life as unknown as KidInner & { toRun: Int32Array }
    const sink = sinkOf(life)
    const held = new Float32Array(life.cap)
    const wasOff = new Set<number>()
    drive(life, 3600, kmh, station, (f) => {
      for (let i = 0; i < life.cap; i++) {
        if (life.kindOf(i) === 'walk' && life.isKid(i) && X.toRun[i] >= 0 && !wasOff.has(X.grp[i])) {
          wasOff.add(X.grp[i])
          groupsOff++
        }
        const p = life.kindOf(i) ? life.positionOf(i) : null
        if (life.kindOf(i) !== 'walk' || life.isKid(i) || !X.hold[i] || !seenAt(f, p!.x, sink.offsets[(sink.base + i) * 3 + 1], p!.z)) {
          held[i] = 0
          continue
        }
        held[i] += f.dt
        if (held[i] > worst) {
          worst = held[i]
          where = `${station} ${kmh} km/h ${hour} h semilla ${seed}`
        }
      }
    }, (k) => hour + k / 1200, undefined, from, undefined, true)
  }
  assert.ok(worst < 8, `un adulto retenido ${worst.toFixed(1)} s a la vista (${where}; ${groupsOff} grupos echan a andar)`)
  // (That the groups set off past one waiting stepped aside is asked of setOff itself: «un adulto en el tramo por
  // delante para al grupo…». These runs barely set a group off at all — 1 in these six, 1 in 24 with three more seeds
  // each, and 0 in both once the forced step of a waiting child stopped asking nearerAdult at a friend's place — so
  // the count here held nothing: removing the stepped-aside pass kept it green.)
})
