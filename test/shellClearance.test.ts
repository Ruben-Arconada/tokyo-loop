import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { Track } from '../src/game/Track.ts'
import { STATIONS } from '../src/data/stations.ts'
import { PLATFORM_GEOM } from '../src/game/platformGeom.ts'
import { planStationKit, type StationKitFamilyModule } from '../src/game/stationKitRecipe.ts'
import { STATION_KIT_SUBSTRATES } from '../src/game/stationKitSubstrate.ts'
import { isPaint, pieceAabb } from '../src/game/stationKitContract.ts'
import {
  ShellClearance,
  placeShell,
  recordStationKit,
  shellBoxes,
  type ShellTrack,
} from '../src/game/stationShells.ts'
import {
  CATENARY_MASTS,
  SHELL_POLES,
  catenaryMasts,
  enforcePoleClearance,
  platformStops,
  poleClearanceReport,
  poleFootXZ,
  shellPoleReport,
  utilityPoles,
  type PoleFrameTrack,
} from '../src/game/poleLayout.ts'
import {
  CORRIDOR,
  CORRIDOR_SAMPLE_LATERALS,
  PLATFORM_GAP_HALF,
  corridorGaps,
  elementRuns,
  shellCorridorSpans,
  type CorridorElement,
  type CorridorSide,
  type CorridorWorld,
} from '../src/game/corridorLayout.ts'
import { FUSHIMI_TORII, RELIGIOUS_CLEARANCE, landmarkPlans, religiousClearance, type LandmarkPlan } from '../src/game/landmarkLayout.ts'
import { auditShellClearance, enforceShellClearance } from '../src/game/shellAudit.ts'
import { tagGroup } from '../src/game/worldHash.ts'

// ————————————————————————————————————————————————————————————————
// Does the world keep clear of the station shells?
//
// Everything built before the StationKit — the two pole lines, the scatter,
// the corridor, the landmark props — knew only the 70 × 11 slab. Reviewers
// found wires through the Fukuoka and Nagoya buildings, a utility pole inside
// Nagoya's, a pine in Kawasaki's pipe rack, and Fushimi Inari's torii three
// units from the platform.
//
// This file runs EVERY family recipe found in src/game/stationkit/ the way
// the game does (recordStationKit, the same recorder the contract uses),
// reduces the pieces to the plan boxes the world asks (stationShells.ts), and
// holds the pure placements to them at all thirty stations. Each rule is then
// proven to bite with a planted fault.
//
// What is NOT here: the trees, houses, pylons and city blocks are placed by
// three-bound builders (Scenery, City) that cannot load under node. They ask
// the same ShellClearance predicate tested below, and the game's load-time
// audit (shellAudit.ts, `data-shell-clearance`) checks what they built.
// ————————————————————————————————————————————————————————————————

const here = dirname(fileURLToPath(import.meta.url))
const familyDir = join(here, '..', 'src', 'game', 'stationkit')
const modules: StationKitFamilyModule[] = []
for (const file of readdirSync(familyDir).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = (await import(pathToFileURL(join(familyDir, file)).href)) as { family?: StationKitFamilyModule }
  assert.ok(mod.family, `${file} debe exportar 'family'`)
  modules.push(mod.family)
}

const track = new Track()
const plan = planStationKit(modules, STATION_KIT_SUBSTRATES)
const records = recordStationKit(track, plan)
const shells = ShellClearance.fromRecords(track, records)
const stops = platformStops(track)
const shellOf = (id: string) => shells.shells.find((s) => s.id === id)!

/** A dead-straight +Z line with one station at t = 0.5, doors left: the frame maths in the simplest world. */
function straightTrack(length = 4000): PoleFrameTrack & ShellTrack {
  return {
    getLength: () => length,
    trenchDepthAt: () => 0,
    pointAt: (t) => ({ x: 0, y: 0, z: t * length }),
    tangentAt: () => ({ x: 0, y: 0, z: 1 }),
    markerFor: () => ({ tFraction: 0.5 }),
  }
}

/** World XZ of a point given in a station's City frame (signed local x = driver's left, z along travel). */
function stationToWorld(index: number, x: number, z: number) {
  const t = track.markerFor(index).tFraction
  const p = track.pointAt(t)
  const f = track.tangentAt(t)
  const fn = Math.hypot(f.x, f.z)
  const fx = f.x / fn
  const fz = f.z / fn
  return { x: p.x + x * fz + z * fx, z: p.z - x * fx + z * fz }
}

// ——— The footprints ———

test('las 27 carcasas se reducen a unas pocas cajas, en pocos ms', () => {
  assert.equal(records.length, 30, 'el plan cubre las 30 estaciones (27 carcasas + 3 sustratos)')
  assert.equal(shells.shells.length, 27, 'los sustratos no entran: nunca salen de la losa')
  const t0 = performance.now()
  const again = ShellClearance.fromRecords(track, records)
  const ms = performance.now() - t0
  for (const s of again.shells) {
    assert.ok(s.boxes.length >= 3 && s.boxes.length <= 24, `${s.id}: ${s.boxes.length} cajas`)
  }
  // A guard against an algorithmic blow-up, not a benchmark: it takes a few ms. With the machine loaded
  // (seven agents and their browsers) it took 796 ms and the old 200 ms bound failed a run of the suite —
  // and the deploy runs the suite before it builds.
  assert.ok(ms < 5000, `reducir 27 carcasas tardó ${ms.toFixed(1)} ms`)
})

test('las cajas cubren cada pieza que se dibuja (salvo la pintura)', () => {
  // Every piece's plan rectangle, sampled on a 0.25 grid inset 1 cm, must
  // fall in some box of its own station whose height range overlaps it.
  for (const r of records) {
    if (r.entry.kind !== 'shell') continue
    const boxes = shellBoxes(r.rec.lod0)
    let uncovered = 0
    for (const p of r.rec.lod0) {
      if (isPaint(p)) continue
      const b = pieceAabb(p)
      for (let x = b.min[0] + 0.01; x <= b.max[0] - 0.01; x += 0.25) {
        for (let z = b.min[2] + 0.01; z <= b.max[2] - 0.01; z += 0.25) {
          const ok = boxes.some((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && q.y1 >= b.max[1] - 1e-9 && q.y0 <= b.min[1] + 1e-9)
          if (!ok) uncovered++
        }
      }
    }
    assert.equal(uncovered, 0, `${STATIONS[r.entry.index].id}: ${uncovered} muestras de pieza fuera de toda caja`)
  }
})

test('el marco de la carcasa es el del kit: x sin signo hacia el andén, z hacia la salida', () => {
  const tr = straightTrack()
  // Heading +Z: the builders' normal (−t.z, 0, t.x) = (−1, 0, 0) is the
  // driver's right, so his left — City's local +X, where a doors-left
  // platform stands — is world +X. Doors-left station: STATIONS[0], Tokyo.
  assert.equal(STATIONS[0].doorSide, 'left')
  const shell = placeShell(tr, 0, [{ x0: 16, x1: 24, z0: 10, z1: 30, y0: -0.6, y1: 9 }])
  const c = new ShellClearance([shell])
  const l = c.toLocal(shell, 20, 2000 + 20)
  assert.ok(Math.abs(l.u - 20) < 1e-9 && Math.abs(l.v - 20) < 1e-9)
  assert.ok(c.blocks(20, 2020, 0.1), 'dentro')
  assert.ok(!c.blocks(-20, 2020, 0.1), 'el mismo punto al otro lado de la vía está libre')
  // The disc test: 1 unit outside the box's edge, radius 1.1 touches, 0.9 does not.
  assert.ok(c.blocks(25, 2020, 1.1) && !c.blocks(25, 2020, 0.9))
  // Heights: a wire over the box's top clears it, one through it does not.
  assert.ok(!c.blocks(20, 2020, 0.1, 9.2) && c.blocks(20, 2020, 0.1, 8.8))
  assert.ok(!c.blocks(20, 2020, 0.1, -Infinity, -0.7), 'debajo del suelo de la caja')
  // The prop rule adds the 0.5 of air: a prop of radius 0.5 needs 1.0 from the box.
  assert.ok(c.propBlocked(24.9, 2020, 0.5) && !c.propBlocked(25.1, 2020, 0.5))
})

// ——— The pole lines ———

test('0 postes ni mástiles dentro de una carcasa, 0 vanos a través, en las 30 estaciones', (t) => {
  const masts = catenaryMasts(track, stops, shells)
  const poles = utilityPoles(track, stops, undefined, shells)
  const cat = poleClearanceReport('catenary', track, masts, stops, shells)
  const util = poleClearanceReport('utility', track, poles, stops, shells)
  t.diagnostic(`catenaria ${JSON.stringify(cat)}`)
  t.diagnostic(`servicios ${JSON.stringify(util)}`)
  for (const r of [cat, util]) {
    assert.equal(r.inShell, 0)
    assert.equal(r.spansInShell, 0)
    assert.equal(r.blocked, 0, `${r.line}: postes sin sitio libre`)
    // The platform contract still holds after the shell pass.
    assert.equal(r.inside, 0)
    assert.equal(r.spans, 0)
    assert.equal(r.inGauge, 0)
  }
  assert.ok(enforcePoleClearance(util, true) && enforcePoleClearance(cat, true))
})

test('la línea de servicios anterior atravesaba las carcasas: el fallo que esto cierra', () => {
  // The 0.2.3 + WP-P line (platform-aware, shell-blind), measured against the shells.
  const old = shellPoleReport('utility', track, utilityPoles(track, stops), shells)
  assert.ok(old.poles > 0, 'ningún poste en una carcasa: la comprobación se ha quedado ciega')
  assert.ok(old.spans > 0, 'ningún vano a través de una carcasa')
  // Nagoya and Fukuoka were the stations seen: both appear.
  const occ = (id: string) => {
    const only = new ShellClearance([shellOf(id)])
    const r = shellPoleReport('utility', track, utilityPoles(track, stops), only)
    return r.poles + r.spans
  }
  assert.ok(occ('nagoya') > 0, 'Nagoya')
  assert.ok(occ('fukuoka') > 0, 'Fukuoka')
  // And the report turns it into a contract failure.
  const report = poleClearanceReport('utility', track, utilityPoles(track, stops), stops, shells)
  assert.throws(() => enforcePoleClearance(report, true), /carcasa/)
})

test('un mástil dentro de una carcasa cruza la vía; el hilo de contacto no se mueve', () => {
  // Planted fault: a vignette block where the right-hand masts stand, past
  // the slab, on a straight track with a doors-RIGHT station (the kit's x is
  // unsigned, so a box at x 4…7 is on the driver's right there).
  const tr = straightTrack()
  const right = STATIONS.findIndex((s) => s.doorSide === 'right')
  const shell = placeShell({ ...tr, markerFor: () => ({ tFraction: 0.5 }) }, right, [{ x0: 4, x1: 7, z0: 40, z1: 66, y0: -0.6, y1: 3 }])
  const only = new ShellClearance([shell])
  const legacy = catenaryMasts(tr)
  const hit = legacy.filter((m) => shellPoleReport('catenary', tr, [m], only).poles > 0)
  assert.ok(hit.length > 0, 'el fallo plantado no alcanza ningún mástil')
  const moved = catenaryMasts(tr, [], only)
  assert.equal(shellPoleReport('catenary', tr, moved, only).poles, 0)
  moved.forEach((m, i) => {
    assert.equal(m.t, legacy[i].t, 'la t (y con ella la catenaria) no se mueve')
    if (hit.includes(legacy[i])) assert.equal(m.offset, -CATENARY_MASTS.offset)
    else assert.equal(m.offset, legacy[i].offset)
  })
})

test('los postes de servicios desplazados quedan a 0,6 u de la carcasa y sus vanos por encima', () => {
  const poles = utilityPoles(track, stops, undefined, shells)
  for (const p of poles) {
    if (p.buried) continue
    const f = poleFootXZ(track, p)
    const y = track.pointAt(p.t).y
    // The shaft: no box at all within 0.6 of it (0.16 of shaft radius).
    assert.equal(shells.hit(f.x, f.z, 0.16 + 0.6, -Infinity, y + 8.4), null, `poste en t=${p.t.toFixed(4)}`)
  }
  assert.ok(SHELL_POLES.utilityPad + 0.35 >= 0.16 + 0.6 - 1e-9)
})

// On the real ring every pole a shell catches already belongs to a run the
// platform pass displaced, so the shell-only steps (1b: a pole IN a shell;
// 2: a wire THROUGH one between two untouched poles) never fire there and
// disabling either left every test above green. These two plant the faults
// those steps exist for, on a straight track with no platform at all.
test('un poste de servicios que solo choca con una carcasa (sin andén) sale de ella', () => {
  const tr = straightTrack()
  // Doors left, heading +Z: the kit's u is world +X, where the line stands at 9.
  // Pole 34 of 68 stands on the marker (z 2000). The block is LOW (a relay
  // hut): the wires pass over it, so only the shaft rule can catch the pole.
  const only = new ShellClearance([placeShell(tr, 0, [{ x0: 7, x1: 11, z0: -10, z1: 10, y0: -0.6, y1: 1.2 }])])
  const legacy = utilityPoles(tr, [], undefined)
  assert.ok(shellPoleReport('utility', tr, legacy, only).poles > 0, 'el fallo plantado no alcanza ningún poste')
  assert.equal(shellPoleReport('utility', tr, legacy, only).spans, 0, 'el fallo plantado debe tocar solo el fuste')
  const moved = utilityPoles(tr, [], undefined, only)
  const r = shellPoleReport('utility', tr, moved, only)
  assert.deepEqual(r, { poles: 0, spans: 0 })
  assert.ok(moved.filter((p) => p.relocated).every((p) => p.offset < 0), 'el poste se aparta por su propio lado, nunca cruza la vía')
})

test('un vano de servicios que atraviesa una carcasa entre dos postes intactos desplaza sus extremos', () => {
  const tr = straightTrack()
  // Between poles 34 (z 2000) and 35 (z 2058.8): under the wire, clear of both feet.
  const only = new ShellClearance([placeShell(tr, 0, [{ x0: 8.5, x1: 9.5, z0: 20, z1: 40, y0: -0.6, y1: 9 }])])
  const legacy = utilityPoles(tr, [], undefined)
  const before = shellPoleReport('utility', tr, legacy, only)
  assert.equal(before.poles, 0, 'el fallo plantado debe tocar solo el hilo')
  assert.ok(before.spans > 0, 'el fallo plantado no corta ningún vano')
  assert.deepEqual(shellPoleReport('utility', tr, utilityPoles(tr, [], undefined, only), only), { poles: 0, spans: 0 })
})

// ——— The corridor ———

const corridorWorld = (withShells: boolean): CorridorWorld => {
  const uji = STATIONS.findIndex((s) => s.id === 'uji')
  const hill = STATIONS.findIndex((s) => s.id === 'kiyomizu')
  const a = track.markerFor(uji).tFraction
  const b = track.markerFor((uji + 1) % STATIONS.length).tFraction
  return {
    crossingT: a + (((b - a + 1) % 1) || 0.02) * 0.55,
    coast: { from: 0.775, to: 0.955, seaSide: 1 },
    hill: { center: track.markerFor(hill).tFraction, window: 0.053, minTrackY: 3.2, crossingClear: 15, stationClear: 46, segment: 7.2 },
    shells: withShells ? shellCorridorSpans(track, shells) : undefined,
  }
}

/** Corridor element samples (every 2 units of each open run) that stand in a shell box. */
function corridorInShells(world: CorridorWorld): number {
  const L = track.getLength()
  const gaps = corridorGaps(track, world)
  const lateral: Record<CorridorElement, Partial<Record<CorridorSide, number>>> = {
    fence: { 1: CORRIDOR.fence.right, [-1]: CORRIDOR.fence.left },
    trough: { 1: (CORRIDOR.trough.inner + CORRIDOR.trough.outer) / 2 },
    ditch: { [-1]: (CORRIDOR.ditch.inner + CORRIDOR.ditch.outer) / 2 },
    hecto: { [-1]: CORRIDOR.hecto.lateral },
  }
  let hits = 0
  for (const element of ['fence', 'trough', 'ditch', 'hecto'] as CorridorElement[]) {
    for (const [sideKey, off] of Object.entries(lateral[element])) {
      const side = Number(sideKey) as CorridorSide
      for (const [a, b] of elementRuns(gaps, element, side, 0, L)) {
        for (let s = a; s <= b; s += 2) {
          const t = s / L
          const p = track.pointAt(t)
          const f = track.tangentAt(t)
          const fn = Math.hypot(f.x, f.z)
          // normal = (−t.z, 0, t.x): + is the driver's right; the CORRIDOR laterals are already signed.
          const x = p.x + (-f.z / fn) * off!
          const z = p.z + (f.x / fn) * off!
          const h = shells.hit(x, z, 0.2, p.y - 0.5, p.y + 1.6)
          if (h) {
            hits++
            if (process.env.DEBUG_CORRIDOR) console.log(element, side, h.station, (s - track.markerFor(h.index).tFraction * L).toFixed(1), h.box)
          }
        }
      }
    }
  }
  return hits
}

test('el corredor (valla, canaleta, cuneta, hectómetros) no entra en ninguna carcasa', () => {
  assert.equal(corridorInShells(corridorWorld(true)), 0)
  // The spans widen the platform gap only where a shell is in the band.
  const spans = shellCorridorSpans(track, shells)
  assert.ok(spans.length > 0)
  for (const s of spans) assert.ok(s.from <= s.to)
  // The scan samples every corridor piece's lateral (the trough's inner face to the right fence).
  assert.ok(Math.min(...CORRIDOR_SAMPLE_LATERALS) <= CORRIDOR.trough.inner && Math.max(...CORRIDOR_SAMPLE_LATERALS) >= CORRIDOR.fence.right)
})

test('el hueco de andén de 0.2.4 (±41) dejaba corredor dentro de alguna carcasa — o no: se dice', (t) => {
  const before = corridorInShells(corridorWorld(false))
  t.diagnostic(`muestras de corredor dentro de una carcasa con el hueco fijo de ±${PLATFORM_GAP_HALF}: ${before}`)
  // Planted fault: a vignette in the corridor band 50…60 past a station's
  // marker must be cut out by its span, and is not without it.
  const station = shellOf('kawasaki')
  const planted = new ShellClearance([{ ...station, boxes: [...station.boxes, { x0: 5, x1: 7.4, z0: 50, z1: 60, y0: -0.6, y1: 1.2 }] }])
  const L = track.getLength()
  const gapsWith = corridorGaps(track, { ...corridorWorld(false), shells: shellCorridorSpans(track, planted) })
  const gapsWithout = corridorGaps(track, corridorWorld(false))
  const i = station.index
  const s = track.markerFor(i).tFraction * L + 55
  const side: CorridorSide = STATIONS[i].doorSide === 'left' ? -1 : 1
  const open = (gaps: ReturnType<typeof corridorGaps>) => elementRuns(gaps, 'fence', side, s - 1, s + 1, 0).length > 0
  assert.equal(open(gapsWithout), true, 'sin la carcasa la valla pasa por la viñeta')
  assert.equal(open(gapsWith), false, 'con la carcasa la valla se corta')
})

// ——— The landmark props ———

test('ningún símbolo religioso a menos de 20 u del borde exterior del andén, y nada de los landmarks en una carcasa', () => {
  const plans = landmarkPlans()
  assert.ok(plans.some((p) => p.religious), 'el torii está en la tabla')
  for (const p of plans) {
    const i = STATIONS.findIndex((s) => s.id === p.station)
    const sign = STATIONS[i].doorSide === 'left' ? 1 : -1
    if (p.religious) assert.ok(religiousClearance(p, sign) >= RELIGIOUS_CLEARANCE, `${p.station}/${p.name}: ${religiousClearance(p, sign).toFixed(1)} u`)
    // Four corners and the centre against the shells (the props are axis-aligned in the station frame).
    for (const [dx, dz] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const w = stationToWorld(i, p.x + dx * p.halfX, p.z + dz * p.halfZ)
      assert.equal(shells.propBlocked(w.x, w.z, 0), false, `${p.station}/${p.name} dentro de la carcasa`)
    }
  }
})

test('el torii de 0.2.3 incumplía las dos reglas', () => {
  const old: LandmarkPlan = { station: 'fushimi-inari', name: 'torii', x: 24, z: 50, halfX: FUSHIMI_TORII.halfSpan, halfZ: FUSHIMI_TORII.halfDepth, religious: true }
  assert.ok(religiousClearance(old, 1) < RELIGIOUS_CLEARANCE)
  // Its old pine at (11, 46) stood in the kit's vignette.
  const i = STATIONS.findIndex((s) => s.id === 'fushimi-inari')
  const w = stationToWorld(i, 11, 46)
  assert.equal(shells.propBlocked(w.x, w.z, 0.45), true)
  // And the far side of the platform band counts as well as the near side.
  assert.equal(religiousClearance({ ...old, x: -24 }, 1), PLATFORM_GEOM.inner - (-24 + FUSHIMI_TORII.halfSpan))
})

// ——— The load-time audit ———

test('la auditoría de carga encuentra una instancia dentro y deja las de la estación', () => {
  const tr = straightTrack()
  const shell = placeShell(tr, 0, [{ x0: 16, x1: 24, z0: 10, z1: 30, y0: -0.6, y1: 9 }])
  const only = new ShellClearance([shell])
  const scene = new THREE.Scene()
  const pool = tagGroup(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 3), 'pine-trunks')
  const m = new THREE.Matrix4()
  pool.setMatrixAt(0, m.makeTranslation(20, 1, 2020)) // inside (doors left: +X heading +Z)
  pool.setMatrixAt(1, m.makeTranslation(-20, 1, 2020)) // across the track
  pool.setMatrixAt(2, m.makeTranslation(20, 1, 1900)) // far along
  scene.add(pool)
  // The station's own pools overlap it by design.
  const own = tagGroup(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 1), 'platform-benches')
  own.setMatrixAt(0, m.makeTranslation(20, 1, 2020))
  scene.add(own)
  const report = auditShellClearance(scene, only)
  assert.equal(report.total, 1)
  assert.deepEqual(report.groups, { 'pine-trunks': 1 })
  assert.throws(() => enforceShellClearance(report, true), /carcasa/)
  assert.equal(enforceShellClearance(report, false, () => {}), false)
  pool.count = 0
  assert.equal(auditShellClearance(scene, only).total, 0)
})
