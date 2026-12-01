import test from 'node:test'
import assert from 'node:assert/strict'
import { PerfLog, perfHeader, PERF_HEADER_UNKNOWN } from '../src/game/PerfLog.ts'
import { addBuildMs, recordBuildMs, resetBuildTimes, timeBuild } from '../src/game/buildTimes.ts'

// ————————————————————————————————————————————————————————————————
// The alignment contract.
//
// This file exists because the first version of the freeze instrumentation
// was off by one frame and nobody could have seen it from the output. The
// interval a frame reports is measured at the TOP of the tick, so it covers
// the previous frame's work, while the GPU resource counts are read after
// THIS frame's render. Pairing them booked a 320 ms compiling render as "a
// normal frame that linked two programs", followed by "a 320 ms frame that
// linked none" — so the column added to prove compilation would have
// disproved it, every single time, on a device we only get to measure once
// in a while.
//
// The rule these tests hold down: whatever caused a slow render must appear
// in the SAME record as that render.
// ————————————————————————————————————————————————————————————————

/** A recorder with a known GPU baseline, as `start()` takes it from the renderer. */
function recorder(programs = 60, texUploads = 0) {
  const log = new PerfLog()
  log.start({ prueba: true }, { programs, textures: 40, texUploads })
  return log
}

/** One frame. `frameMs` is the interval BEFORE it; `renderMs` is its own render. */
function frame(
  log: PerfLog,
  frameMs: number,
  renderMs: number,
  opts: { programs?: number; texUploads?: number; prevTickMs?: number; gapMs?: number; shadowPass?: boolean } = {},
) {
  log.record({
    frameMs,
    renderMs,
    // Default split: our callback took the render plus a little, and whatever
    // is left of the interval was spent outside it.
    prevTickMs: opts.prevTickMs ?? renderMs + 2,
    gapMs: opts.gapMs ?? Math.max(0, frameMs - (renderMs + 2)),
    draws: 100,
    tris: 400_000,
    speedKmh: 95,
    progress: 0.5,
    stationIdx: 7,
    programs: opts.programs ?? 60,
    textures: 40,
    texUploads: opts.texUploads ?? 0,
    shadowPass: opts.shadowPass ?? false,
  })
}

function hitchesOf(log: PerfLog): number[][] {
  return JSON.parse(log.export()).hitches
}

// Column indices, named so the assertions read as claims rather than arithmetic.
const MS = 1
const RENDER_MS = 2
const PREV_TICK_MS = 3
const GAP_MS = 4
const NEW_PROGRAMS = 9
const NEW_TEXTURES = 10

test('un render lento y los programas que enlazó caen en el MISMO registro', () => {
  const log = recorder(60)
  frame(log, 16.7, 15, { programs: 60 })
  // The compiling render: 320 ms, and two programs linked during it.
  frame(log, 16.7, 320, { programs: 62 })
  // The next frame's INTERVAL is what contains those 320 ms — the trap.
  frame(log, 320, 15, { programs: 62 })
  frame(log, 16.7, 15, { programs: 62 })

  const h = hitchesOf(log)
  assert.equal(h.length, 1, 'un solo tirón: el eco del fotograma siguiente no se cuenta aparte')
  assert.equal(h[0][RENDER_MS], 320)
  assert.equal(h[0][NEW_PROGRAMS], 2, 'los programas tienen que ir CON su render, no con el fotograma siguiente')
})

test('lo mismo para una subida de textura', () => {
  const log = recorder(60, 3)
  frame(log, 16.7, 15, { texUploads: 3 })
  frame(log, 16.7, 320, { texUploads: 4 })
  frame(log, 320, 15, { texUploads: 4 })

  const h = hitchesOf(log)
  assert.equal(h.length, 1)
  assert.equal(h[0][NEW_TEXTURES], 1)
  assert.equal(h[0][NEW_PROGRAMS], 0, 'una subida de textura no puede leerse como compilación')
})

test('un parón FUERA del render se sigue viendo, y sin recursos', () => {
  const log = recorder(60)
  frame(log, 16.7, 15)
  // Speech, storage, GC — anything that blocks between renders.
  frame(log, 320, 15)
  frame(log, 16.7, 15)

  const h = hitchesOf(log)
  assert.equal(h.length, 1, 'suprimir el eco no puede tragarse un parón real')
  assert.equal(h[0][MS], 320)
  assert.ok(h[0][RENDER_MS] < 50, 'el render fue normal: el parón estaba en otra parte')
  assert.equal(h[0][NEW_PROGRAMS], 0)
  assert.equal(h[0][NEW_TEXTURES], 0)
})

test('la línea base viene de start(), así que el primer render no se traga sus compilaciones', () => {
  const log = recorder(60)
  // The very first frame of the lap compiles — the likeliest frame of all to.
  frame(log, 16.7, 320, { programs: 64 })

  const h = hitchesOf(log)
  assert.equal(h[0][NEW_PROGRAMS], 4)
  const summary = JSON.parse(log.export()).summary
  assert.equal(summary.programs0, 60, 'la base es la del renderer al empezar, no la del primer fotograma')
  assert.equal(summary.programsEnd, 64)
})

test('los tirones se ordenan por el PEOR de los dos relojes', () => {
  const log = recorder(60)
  // A slow render (ordinary interval by construction) and a plain slow frame.
  frame(log, 16.7, 300, { programs: 61 })
  frame(log, 300, 15, { programs: 61 })
  frame(log, 60, 15)
  frame(log, 16.7, 15)

  const h = hitchesOf(log)
  // Sorting on the interval alone would have put the 60 ms blip above the
  // 300 ms render — and the cap would eventually drop the evidence.
  assert.equal(h[0][RENDER_MS], 300)
  assert.equal(h[1][MS], 60)
})

test('el resumen distingue textura RESIDENTE de textura SUBIDA', () => {
  const log = recorder(60, 5)
  // The destination roll is disposed and rebuilt: one leaves, one arrives, so
  // the resident count never moves — but a NEW upload did happen.
  frame(log, 16.7, 15, { texUploads: 5 })
  frame(log, 16.7, 15, { texUploads: 6 })

  const s = JSON.parse(log.export()).summary
  assert.equal(s.textures0, s.texturesEnd, 'el total residente se queda plano, que es justo el punto ciego')
  assert.equal(s.texUploads0, 5)
  assert.equal(s.texUploadsEnd, 6)
})

test('ms, prevTickMs y gapMs describen el MISMO intervalo y cuadran', () => {
  const log = recorder(60)
  frame(log, 16.7, 15)
  // 320 ms de los que solo 8 son nuestro callback: el resto, fuera.
  frame(log, 320, 5, { prevTickMs: 8, gapMs: 312 })
  frame(log, 16.7, 15)

  const h = hitchesOf(log)
  assert.equal(h.length, 1)
  assert.equal(h[0][PREV_TICK_MS], 8)
  assert.equal(h[0][GAP_MS], 312)
  // La suma es la propiedad que hace comparables las tres columnas — sin ella
  // volvemos a mezclar fotogramas, que es el fallo que las trajo aquí.
  assert.ok(Math.abs(h[0][MS] - (h[0][PREV_TICK_MS] + h[0][GAP_MS])) <= 1)
})

test('un parón DENTRO de nuestro callback no se confunde con uno de fuera', () => {
  const log = recorder(60)
  frame(log, 16.7, 15)
  // Aquí el callback anterior SÍ tardó 300 ms y el hueco fue normal.
  frame(log, 320, 5, { prevTickMs: 300, gapMs: 20 })

  const h = hitchesOf(log)
  assert.equal(h[0][PREV_TICK_MS], 300)
  assert.ok(h[0][GAP_MS] < 50, 'el hueco pequeño dice que el tiempo se fue en nuestro código')
})

test('el retraso de un temporizador separa a la víctima del culpable', () => {
  const log = recorder(60)
  // A callback that ran when it was due: it cannot have been waiting behind
  // a block, so if a stall follows it, it is a candidate for having caused it.
  log.bookLag('a:tmr-culprit', 1.4)
  // One that ran 320 ms late: it was stuck behind the block. Whatever the tag
  // on the hitch says, this one is a witness.
  log.bookLag('a:tmr-victim', 318)

  const costs = JSON.parse(log.export()).costs
  assert.equal(costs['lag:a:tmr-culprit'][2], 1.4)
  assert.ok(costs['lag:a:tmr-victim'][2] > 300)
  // The distinction is the whole point: a tag alone cannot make it, because a
  // hitch collects marks from a window reaching past its own start.
  assert.ok(costs['lag:a:tmr-victim'][2] > costs['lag:a:tmr-culprit'][2] * 100)
})

test('el retraso no se contabiliza si no se está grabando', () => {
  const log = new PerfLog()
  log.bookLag('a:tmr-x', 500)
  log.start({ prueba: true }, { programs: 0, textures: 0, texUploads: 0 })
  const costs = JSON.parse(log.export()).costs
  assert.equal(costs['lag:a:tmr-x'], undefined)
})

test('una grabación nueva no hereda segmentos de la anterior', () => {
  const log = new PerfLog()
  log.start({ prueba: 1 }, { programs: 0, textures: 0, texUploads: 0 })
  log.setSegment('vieja')
  frame(log, 16, 8, { programs: 0 })
  log.stop()

  log.start({ prueba: 2 }, { programs: 0, textures: 0, texUploads: 0 })
  log.setSegment('nueva')
  frame(log, 16, 8, { programs: 0 })
  log.stop()

  assert.deepEqual(Object.keys(JSON.parse(log.export()).segments), ['nueva'])
})

// ————————————————————————————————————————————————————————————————
// v6: the header.
//
// The release candidate changes what a lap can be driven UNDER — framing,
// quality tier, a dozen graphics flags. A log that does not say which were on
// can only be compared by trusting that nothing was, and "nothing changed" is
// the assumption every one of the tests above exists because of.
// ————————————————————————————————————————————————————————————————

test('v6: la cabecera lleva muted, encuadre, calidad y banderas gráficas', () => {
  const log = new PerfLog()
  log.start(
    { muted: true, frame: 'legacy', quality: 'high', gfx: ['terrain=lite', 'dpr=2.6'], camera: 'cab' },
    { programs: 0, textures: 0, texUploads: 0 },
  )
  const out = JSON.parse(log.export())
  assert.equal(out.v, 6)
  assert.deepEqual(out.head, { muted: true, frame: 'legacy', cabView: PERF_HEADER_UNKNOWN, cabViewSource: PERF_HEADER_UNKNOWN, quality: 'high', flags: ['dpr=2.6', 'terrain=lite'] })
  // Gathered, not moved: tools that read the old context keys keep working.
  assert.equal(out.ctx.muted, true)
  assert.equal(out.ctx.camera, 'cab')
})

test('v6: una cabecera sin datos dice que no lo sabe, no que todo es lo de siempre', () => {
  const head = perfHeader({})
  assert.equal(head.muted, null)
  assert.equal(head.frame, PERF_HEADER_UNKNOWN)
  assert.equal(head.cabView, PERF_HEADER_UNKNOWN)
  assert.equal(head.cabViewSource, PERF_HEADER_UNKNOWN)
  assert.equal(head.quality, PERF_HEADER_UNKNOWN)
  assert.deepEqual(head.flags, [])
  // A wrong TYPE is as unknown as a missing key — `muted: 'no'` is not false.
  assert.equal(perfHeader({ muted: 'no', frame: 7, quality: '', gfx: 'dpr=2' }).muted, null)
  assert.equal(perfHeader({ frame: 7 }).frame, PERF_HEADER_UNKNOWN)
  assert.equal(perfHeader({ quality: '' }).quality, PERF_HEADER_UNKNOWN)
  assert.deepEqual(perfHeader({ gfx: 'dpr=2' }).flags, [])
})

test('v6 + buildMs: la cabecera lleva los tiempos de construcción (cabina, tejido, bosquetes, cordillera) y no toca nada más', () => {
  resetBuildTimes()
  const before = JSON.parse(new PerfLog().export())
  // Nothing built yet: every builder says so, none says zero.
  assert.deepEqual(before.buildMs, { cabBake: null, fabric: null, groves: null, ridge: null, nearRow: null, parcels: null, facStatic: null, street: null })
  recordBuildMs('cabBake', 4.256)
  assert.equal(timeBuild('ridge', () => 42), 42, 'timeBuild devuelve lo que construye')
  recordBuildMs('fabric', 31.4)
  const log = new PerfLog()
  log.start({ muted: false, frame: 'wide', quality: 'high', gfx: ['fabric=off', 'towergrid=off'] }, { programs: 0, textures: 0, texUploads: 0 })
  const out = JSON.parse(log.export())
  assert.equal(out.v, 6)
  assert.equal(out.buildMs.cabBake, 4.26)
  assert.equal(out.buildMs.fabric, 31.4)
  assert.equal(out.buildMs.groves, null)
  assert.ok(typeof out.buildMs.ridge === 'number' && out.buildMs.ridge >= 0)
  // The fourth train's two builders: the strip is timed whole, the parcels' occupancy adds up its two terrain materials.
  assert.equal(out.buildMs.nearRow, null)
  addBuildMs('parcels', 120.004)
  addBuildMs('parcels', 170.5)
  assert.equal(JSON.parse(new PerfLog().export()).buildMs.parcels, 290.5)
  // Beside the conditions, not among them: `head` is what two laps must share.
  assert.deepEqual(out.head, { muted: false, frame: 'wide', cabView: PERF_HEADER_UNKNOWN, cabViewSource: PERF_HEADER_UNKNOWN, quality: 'high', flags: ['fabric=off', 'towergrid=off'] })
  // Same top-level keys as before, plus buildMs, in the same place relative to the others.
  assert.deepEqual(Object.keys(out), ['v', 'seed', 'head', 'buildMs', 'ctx', 'summary', 'bins', 'hitches', 'segments', 'costs'])
  resetBuildTimes()
})

test('v6: sin banderas la lista va vacía, que es «lo que recibe cualquier jugador»', () => {
  const head = perfHeader({ muted: false, frame: 'legacy', cabView: 'classic', cabViewSource: 'default', quality: 'high', gfx: [] })
  assert.deepEqual(head, { muted: false, frame: 'legacy', cabView: 'classic', cabViewSource: 'default', quality: 'high', flags: [] })
})

// D4-1 (Sam): the cab view in force and its origin travel ALWAYS, the default
// included — the only way to tell a probe driven with «wide» picked in Pause
// (no URL flag anywhere) from one driven with the classic view.
test('D4-1: con la preferencia en wide y sin URL, la cabecera dice wide/pref', async () => {
  const store = new Map<string, string>()
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  }
  const g = globalThis as { localStorage?: unknown }
  const before = g.localStorage
  g.localStorage = fake
  try {
    const { _resetCabViewForTest, getCabView, getCabViewSource } = await import('../src/game/cabView.ts')
    // What Game puts in the context, read the way Game reads it.
    const ctxNow = () => ({ muted: false, frame: 'fit', cabView: getCabView(), cabViewSource: getCabViewSource(), quality: 'high', gfx: [] })
    _resetCabViewForTest('', 'auto')
    assert.deepEqual([perfHeader(ctxNow()).cabView, perfHeader(ctxNow()).cabViewSource], ['classic', 'default'])
    store.set('yamanote-cab-view', 'wide')
    _resetCabViewForTest('', 'auto')
    const log = new PerfLog()
    log.start(ctxNow(), { programs: 0, textures: 0, texUploads: 0 })
    const out = JSON.parse(log.export())
    assert.equal(out.head.cabView, 'wide')
    assert.equal(out.head.cabViewSource, 'pref')
    // Nothing on the URL, so nothing in the flags: the header is the only witness.
    assert.deepEqual(out.head.flags, [])
    // A URL value wins and says so; ?canon says so too.
    _resetCabViewForTest('?cabview=classic', 'classic')
    assert.deepEqual([perfHeader(ctxNow()).cabView, perfHeader(ctxNow()).cabViewSource], ['classic', 'url'])
    _resetCabViewForTest('?canon', 'auto')
    assert.deepEqual([perfHeader(ctxNow()).cabView, perfHeader(ctxNow()).cabViewSource], ['classic', 'canon'])
  } finally {
    g.localStorage = before
  }
})

test('shadowPass sigue significando lo mismo: fotogramas en los que el sol proyectó DE VERDAD', () => {
  const log = recorder(60)
  frame(log, 16.7, 15, { shadowPass: true })
  frame(log, 16.7, 15, { shadowPass: false })
  frame(log, 16.7, 15, { shadowPass: true })
  const s = JSON.parse(log.export()).summary
  // The header says nothing about shadows on purpose: `ctx.shadows` is the
  // renderer SETTING and this is whether the pass ran. A lap under a closed
  // sky has the first and none of the second.
  assert.equal(s.shadowFrames, 2)
  assert.equal(s.frames, 3)
})
