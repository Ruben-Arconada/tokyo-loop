import test from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS } from '../src/data/stations.ts'
import {
  BASE_POSES,
  COST_TABLE_GRID,
  POSE_DEFAULTS,
  costTableMarkdown,
  costTablePoses,
  findBasePose,
  parsePoseParam,
  poseOf,
  resolvePose,
  stationIndexOf,
  type CostRow,
} from '../src/dev/basePoses.ts'

// ————————————————————————————————————————————————————————————————
// A pose is the record of what a capture is OF. If the record can be read two
// ways, or quietly falls back to something else, two people comparing "the
// same frame" are not — which is the failure the harness exists to end.
// ————————————————————————————————————————————————————————————————

test('la tabla base es la del acta: 48 poses en sus siete bloques', () => {
  const count = (block: string) => BASE_POSES.filter((p) => p.block === block).length
  assert.equal(BASE_POSES.length, 48)
  assert.deepEqual(
    { A: count('A'), B: count('B'), C: count('C'), D: count('D'), E: count('E'), F: count('F'), P: count('P') },
    { A: 13, B: 14, C: 4, D: 1, E: 12, F: 3, P: 1 },
  )
  // Ids are how two capture folders line up; a duplicate would overwrite a frame.
  assert.equal(new Set(BASE_POSES.map((p) => p.id.toLowerCase())).size, BASE_POSES.length)
})

test('todas las poses base se resuelven, sin HUD y en un formato del protocolo', () => {
  for (const base of BASE_POSES) {
    const p = resolvePose(poseOf(base))
    assert.equal(p.hud, false, base.id)
    assert.ok(p.stationIndex >= 0 && p.stationIndex < STATIONS.length, base.id)
    assert.ok(
      (base.viewport[0] === 800 && base.viewport[1] === 370) || (base.viewport[0] === 640 && base.viewport[1] === 480),
      `${base.id}: ${base.viewport.join('×')}`,
    )
  }
})

test('bloque B: siete horas en Nagoya y en Takayama, incluida la hora azul', () => {
  for (const station of ['nagoya', 'takayama']) {
    const hours = BASE_POSES.filter((p) => p.block === 'B' && p.station === station).map((p) => p.hour)
    assert.deepEqual(hours, [7.5, 10.5, 13, 16, 17.5, 18.75, 21.5])
  }
  assert.ok(findBasePose('B-nagoya-1845'), '18:45 se escribe 1845, no 1875')
  assert.ok(findBasePose('b-TAKAYAMA-0730'), 'los ids no distinguen mayúsculas')
})

test('bloque D es el primer fotograma del juego: en Tokyo, con Yokohama por delante', () => {
  const d = resolvePose(poseOf(findBasePose('D-tokyo-start')!))
  assert.equal(d.station, 'tokyo')
  assert.equal(d.distance, 0)
  assert.equal(d.state, 'departed')
  assert.equal(d.hour, 7.5)
})

test('bloque E: parado en el andén y la cámara de la estación, en las seis', () => {
  const stations = ['tokyo', 'takayama', 'fukuoka', 'kamakura', 'kiyomizu', 'dotonbori']
  for (const station of stations) {
    const stopped = resolvePose(poseOf(findBasePose(`E-${station}-stopped`)!))
    assert.deepEqual([stopped.distance, stopped.state, stopped.camera], [0, 'stopped', 'cab'])
    const cctv = resolvePose(poseOf(findBasePose(`E-${station}-cctv`)!))
    assert.deepEqual([cctv.distance, cctv.state, cctv.camera], [0, 'stopped', 'platform'])
  }
})

test('la pose de los postes mira un andén de puerta DERECHA, que es donde están los mástiles', () => {
  const p = resolvePose(poseOf(findBasePose('P-ginza-cctv')!))
  assert.equal(STATIONS[p.stationIndex].doorSide, 'right')
  assert.equal(p.camera, 'platform')
})

test('una pose sin más que la estación es el escenario canónico a 300 u', () => {
  const p = resolvePose({ station: 'nagoya' })
  assert.deepEqual(
    [p.distance, p.camera, p.hour, p.season, p.weather, p.hud, p.state],
    [POSE_DEFAULTS.distance, 'cab', 13, 'spring', 'clear', true, 'approach'],
  )
  assert.equal(p.yaw, null, 'sin mirada pedida, cada vista usa la suya')
})

test('el estado se deduce de la distancia salvo que se diga otra cosa', () => {
  assert.equal(resolvePose({ station: 0, distance: 0 }).state, 'stopped')
  assert.equal(resolvePose({ station: 0, distance: 120 }).state, 'approach')
  assert.equal(resolvePose({ station: 0, distance: -40 }).state, 'departed')
  assert.equal(resolvePose({ station: 0, distance: 0, state: 'departed' }).state, 'departed')
  // Stopped a little short is a real pose; the two below are contradictions.
  assert.equal(resolvePose({ station: 0, distance: 5, state: 'stopped' }).state, 'stopped')
  assert.throws(() => resolvePose({ station: 0, distance: 120, state: 'departed' }), /departed/)
  assert.throws(() => resolvePose({ station: 0, distance: -40, state: 'approach' }), /departed/)
})

test('una estación se puede nombrar como la escribiría cualquiera', () => {
  const nagoya = STATIONS.findIndex((s) => s.id === 'nagoya')
  assert.equal(stationIndexOf('nagoya'), nagoya)
  assert.equal(stationIndexOf('Nagoya'), nagoya)
  for (const [i, station] of STATIONS.entries()) {
    assert.equal(stationIndexOf(station.id), i)
    assert.equal(stationIndexOf('place:' + station.nameEn), i)
  }
  assert.equal(stationIndexOf(`JL${nagoya + 1}`), nagoya, 'código de línea, que empieza en 1')
  assert.equal(stationIndexOf(nagoya), nagoya, 'índice, que empieza en 0')
  assert.equal(stationIndexOf(String(nagoya)), nagoya)
  assert.equal(stationIndexOf('Dōtonbori'), STATIONS.findIndex((s) => s.id === 'dotonbori'))
  assert.equal(stationIndexOf('Fushimi Inari'), STATIONS.findIndex((s) => s.id === 'fushimi-inari'))
  assert.equal(stationIndexOf('shirakawa go'), STATIONS.findIndex((s) => s.id === 'shirakawa-go'))
  for (const bad of ['', 'osaka', 'JL48', 'JL0', '47', '-1']) assert.equal(stationIndexOf(bad), -1, bad)
  assert.equal(stationIndexOf(47), -1)
  assert.equal(stationIndexOf(1.5), -1)
})

test('lo que no es una pose se rechaza, en vez de caer en Tokyo a mediodía', () => {
  assert.throws(() => resolvePose({ station: 'osaka' }), /estación desconocida/)
  assert.throws(() => resolvePose({ station: 'nara', camera: 'drone' as never }), /camera/)
  assert.throws(() => resolvePose({ station: 'nara', season: 'monsoon' as never }), /season/)
  assert.throws(() => resolvePose({ station: 'nara', weather: 'fog' as never }), /weather/)
  assert.throws(() => resolvePose({ station: 'nara', hour: 25 }), /hour/)
  assert.throws(() => resolvePose({ station: 'nara', hour: Number.NaN }), /hour/)
  assert.throws(() => resolvePose({ station: 'nara', distance: Number.POSITIVE_INFINITY }), /distance/)
  assert.throws(() => resolvePose({ station: 'nara', settle: 500 }), /settle/)
  assert.throws(() => resolvePose(null as never), /objeto/)
  // 24:00 is midnight, not an error and not a 25th hour.
  assert.equal(resolvePose({ station: 'nara', hour: 24 }).hour, 0)
})

test('?pose= con pares clave:valor', () => {
  const p = resolvePose(parsePoseParam('station:nara,distance:120,hour:16.5,camera:exterior,season:autumn,weather:rain,hud:off,yaw:-0.4,speed:80')!)
  assert.deepEqual(
    [p.station, p.distance, p.hour, p.camera, p.season, p.weather, p.hud, p.yaw, p.speedKmh],
    ['nara', 120, 16.5, 'exterior', 'autumn', 'rain', false, -0.4, 80],
  )
  // `=` and `;` are accepted too: both survive a query string untouched.
  assert.deepEqual(resolvePose(parsePoseParam('station=tokyo;distance=0;state=departed')!).state, 'departed')
  assert.equal(resolvePose(parsePoseParam('station:tokyo,hud:on')!).hud, true)
})

test('?pose= con el id de una pose base, y con un campo cambiado', () => {
  const base = resolvePose(parsePoseParam('B-nagoya-1300')!)
  assert.deepEqual([base.station, base.hour, base.hud], ['nagoya', 13, false])
  const tweaked = resolvePose(parsePoseParam('B-nagoya-1300,hud:on,hour:14')!)
  assert.deepEqual([tweaked.station, tweaked.hour, tweaked.hud], ['nagoya', 14, true])
  // Order does not decide who wins: a pair overrides the row either way.
  assert.equal(resolvePose(parsePoseParam('hour:14,B-nagoya-1300')!).hour, 14)
})

test('?pose= en JSON, por si se tiene a mano', () => {
  const p = resolvePose(parsePoseParam('{"station":"kiyomizu","camera":"exterior","hour":18.75}')!)
  assert.deepEqual([p.station, p.camera, p.hour], ['kiyomizu', 'exterior', 18.75])
})

test('un ?pose= que no se entiende lo dice', () => {
  assert.equal(parsePoseParam(''), null)
  assert.equal(parsePoseParam(null), null)
  assert.throws(() => parsePoseParam('Z-no-existe'), /no es una pose base/)
  assert.throws(() => parsePoseParam('station:nara,hora:13'), /clave desconocida/)
  assert.throws(() => parsePoseParam('station:nara,hour:tarde'), /no es un número/)
  assert.throws(() => parsePoseParam('station:nara,hud:quizá'), /hud/)
  assert.throws(() => parsePoseParam('hour:13'), /falta la estación/)
})

// ——— The cost table ———

test('la tabla de coste es 11 estaciones × 3 cámaras × mediodía y noche, por pose', () => {
  const poses = costTablePoses()
  assert.equal(poses.length, 11 * 3 * 2)
  assert.equal(new Set(poses.map((p) => p.id)).size, poses.length)
  // The eleven are the stations of the "before" captures — the same places
  // the diagnosis was made on, so the costs and the pictures line up.
  const before = new Set(BASE_POSES.filter((p) => p.block === 'A').map((p) => String(p.station)))
  assert.deepEqual([...COST_TABLE_GRID.stations].sort(), [...before].sort())
  for (const p of poses) {
    const r = resolvePose(p)
    assert.equal(r.hud, false, p.id)
    assert.equal(r.distance, POSE_DEFAULTS.distance, p.id)
    assert.ok(r.hour === 13 || r.hour === 22, p.id)
  }
  // Station, then hour, then camera: the order the cumulative columns are read in.
  assert.deepEqual(
    poses.slice(0, 4).map((p) => p.id),
    ['tokyo-cab-1300', 'tokyo-exterior-1300', 'tokyo-platform-1300', 'tokyo-cab-2200'],
  )
})

test('la tabla en Markdown agrupa los miles y no inventa un cero donde no hubo medida', () => {
  const row: CostRow = {
    id: 'nagoya-cab-1300',
    station: 'nagoya',
    camera: 'cab',
    hour: 13,
    draws: 193,
    triangles: 652988,
    shadowActive: true,
    shadowDraws: 37,
    shadowTriangles: 182714,
    programs: 72,
    textureMib: 78.63,
    gpuMs: 2.074,
    cpuRenderMs: 1,
  }
  const md = costTableMarkdown([row, { ...row, id: 'nagoya-cab-2200', shadowActive: false, gpuMs: null, textureMib: null }])
  const lines = md.split('\n')
  assert.equal(lines.length, 4)
  assert.equal(lines[0].split('|').length, lines[2].split('|').length, 'cabecera y filas con las mismas columnas')
  assert.match(lines[2], /\| nagoya-cab-1300 \| 193 \| 652\.988 \| sí \| 37 \| 182\.714 \| 72 \| 78,6 \| 2,07 \| 1,00 \|/)
  // No timer, no number: «n/d», never 0,00.
  assert.match(lines[3], /\| no \|.*\| n\/d \| n\/d \| 1,00 \|/)
})
