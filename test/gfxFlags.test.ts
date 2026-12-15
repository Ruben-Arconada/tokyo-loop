import test from 'node:test'
import assert from 'node:assert/strict'
import { GFX, GFX_DEFAULTS, activeGfxFlags, gfxToolsAllowed, parseGfxFlags, playerGfxFlags } from '../src/game/gfxFlags.ts'

test('colour and grain can be compared separately in development', () => {
  for (const film of ['off', 'on', 'grain']) {
    const url = '?film=' + film
    const flags = parseGfxFlags(url, true)
    assert.equal(flags.film, film)
    assert.deepEqual(activeGfxFlags(flags), film === GFX_DEFAULTS.film ? [] : ['film=' + film])
    assert.equal(playerGfxFlags(url).film, GFX_DEFAULTS.film)
  }
  assert.equal(parseGfxFlags('?film=unknown', true).film, GFX_DEFAULTS.film)
})

test('district scenery can be inspected separately without exposing debug switches to players', () => {
  for (const key of ['grove', 'shops', 'deer', 'shrines', 'traffic', 'mountainstops', 'hanami', 'passing', 'carriage', 'bore', 'places', 'analog', 'canopy', 'polish'] as const) {
    const url = '?' + key + '=off'
    assert.deepEqual(activeGfxFlags(parseGfxFlags(url, true)), [key + '=false'])
    assert.equal(playerGfxFlags(url)[key], true)
  }
})

test('0.3.3 isolates art, threshold and carriage occupancy, only in development', () => {
  for (const [param, key] of [['travellers','travellerArt'], ['threshold','thresholdWalk'], ['occupied','occupiedWindows'], ['matsuri','matsuri'], ['neighbours','neighbours']] as const) {
    const url = '?' + param + '=off'
    assert.deepEqual(activeGfxFlags(parseGfxFlags(url, true)), [key + '=false'])
    assert.equal(playerGfxFlags(url)[key], true)
  }
})

test('0.3.2 desk and driver can be compared separately without changing player preferences', () => {
  for (const [param, key] of [['portraitdesk', 'portraitDesk'], ['seated', 'seatedDriver']] as const) {
    const url = '?' + param + '=off'
    assert.deepEqual(activeGfxFlags(parseGfxFlags(url, true)), [key + '=false'])
    assert.equal(playerGfxFlags(url)[key], true)
  }
})

test('0.3.1 sleeper and tunnel comparisons are independent and development-only', () => {
  for (const [param, key] of [['plates', 'sleeperPlates'], ['tunnelwash', 'tunnelWash']] as const) {
    const url = '?' + param + '=off'
    assert.deepEqual(activeGfxFlags(parseGfxFlags(url, true)), [key + '=false'])
    assert.equal(playerGfxFlags(url)[key], true)
    assert.equal(parseGfxFlags('', true)[key], true)
  }
})

test('0.3.0 cab and livery comparisons never override player settings in production', () => {
  for (const [param, key] of [['driver','cabDriver'], ['showa','showa'], ['patina','cabPatina'], ['craft','cabCraft']] as const) {
    const url = '?' + param + '=off'
    assert.equal(parseGfxFlags(url, true)[key], false)
    assert.equal(playerGfxFlags(url)[key], true)
    assert.equal(parseGfxFlags('', true)[key], true)
  }
})

// ————————————————————————————————————————————————————————————————
// The graphics flags are how the release candidate gets compared against the
// image it replaces, and how a failed device probe gets walked back one rung
// at a time. Two properties carry that: a flag nobody asked for must be
// exactly what ships, and whatever IS on must show up in the log's header.
// ————————————————————————————————————————————————————————————————

test('sin parámetros, las banderas son lo que recibe cualquier jugador', () => {
  assert.deepEqual(parseGfxFlags('', true), GFX_DEFAULTS)
  assert.deepEqual(parseGfxFlags('?canon&seed=otra', true), GFX_DEFAULTS)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('', true)), [])
})

test('?dpr= fuerza el pixel ratio, pero solo donde se permiten herramientas de medida', () => {
  assert.equal(parseGfxFlags('?dpr=2.6', true).dpr, 2.6)
  assert.equal(parseGfxFlags('?canon&dpr=1&capture', true).dpr, 1)
  // A deployed build outside tester mode: the flag is not there at all, so a
  // shared link cannot make someone's phone render 2.6× and blame the game.
  assert.equal(parseGfxFlags('?dpr=2.6', false).dpr, null)
})

test('un ?dpr= ilegible vuelve a la regla que se publica, no a una tercera configuración', () => {
  for (const bad of ['?dpr=', '?dpr=abc', '?dpr=0', '?dpr=-2', '?dpr=NaN', '?dpr=Infinity', '?dpr=%20']) {
    assert.equal(parseGfxFlags(bad, true).dpr, null, bad)
  }
})

test('?dpr= se acota a un rango en el que el resultado sigue siendo el juego', () => {
  assert.equal(parseGfxFlags('?dpr=0.1', true).dpr, 0.5)
  assert.equal(parseGfxFlags('?dpr=9', true).dpr, 4)
  assert.equal(parseGfxFlags('?dpr=3', true).dpr, 3)
})

test('la cabecera del log lista lo que difiere de lo publicado, y nada más', () => {
  assert.deepEqual(activeGfxFlags({ ...GFX_DEFAULTS, dpr: 2.6 }), ['dpr=2.6'])
  assert.deepEqual(activeGfxFlags({ ...GFX_DEFAULTS }), [])
  // Generic over the fields: a flag added to GfxFlags later is reported
  // without anyone remembering to list it. The cast stands in for that
  // future interface.
  const future = { dpr: null, terrain: 'lite', shadowStride: true } as unknown as typeof GFX_DEFAULTS
  const futureDefaults = { dpr: null, terrain: 'full', shadowStride: false } as unknown as typeof GFX_DEFAULTS
  assert.deepEqual(activeGfxFlags(future, futureDefaults), ['shadowStride=true', 'terrain=lite'])
  assert.deepEqual(activeGfxFlags(futureDefaults, futureDefaults), [])
})

test('?warmup=off es un fusible para cualquiera, no una herramienta de medida', () => {
  assert.equal(parseGfxFlags('', false).warmup, true)
  assert.equal(parseGfxFlags('?warmup=off', false).warmup, false)
  assert.equal(parseGfxFlags('?warmup=off', true).warmup, false)
  // Anything else is the shipped behaviour: the fuse has one position.
  assert.equal(parseGfxFlags('?warmup=1', true).warmup, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?warmup=off', false)), ['warmup=false'])
})

test('fuera de un navegador no hay herramientas ni banderas', () => {
  // This is what lets PerfLog's own tests import the game's modules under node.
  assert.equal(gfxToolsAllowed(), false)
  assert.deepEqual(GFX, GFX_DEFAULTS)
  assert.ok(Object.isFrozen(GFX))

test('?occluder=legacy devuelve el orden de dibujo de 0.2.3', () => {
  assert.equal(parseGfxFlags('', false).occluder, true)
  assert.equal(parseGfxFlags('?occluder=legacy', false).occluder, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?occluder=legacy', false)), ['occluder=false'])
})
})

test('?poles=legacy devuelve los postes de 0.2.3, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).poleClearance, true)
  assert.equal(parseGfxFlags('?poles=legacy', false).poleClearance, false)
  assert.equal(parseGfxFlags('?poles=1', true).poleClearance, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?poles=legacy', false)), ['poleClearance=false'])
})

test('?facade=legacy devuelve las fachadas de 0.2.3 a cualquiera, y lo dice en el log', () => {
  assert.equal(GFX_DEFAULTS.facadeLegacy, false)
  assert.equal(parseGfxFlags('?facade=legacy', false).facadeLegacy, true)
  assert.equal(parseGfxFlags('?facade=metric', true).facadeLegacy, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?canon&facade=legacy', true)), ['facadeLegacy=true'])
})

test('?houses=legacy devuelve las paredes de casa de 0.2.3, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).houseArt, true)
  assert.equal(parseGfxFlags('?houses=legacy', false).houseArt, false)
  assert.equal(parseGfxFlags('?canon&houses=legacy', true).houseArt, false)
  // One position for the fuse: anything else is what ships.
  assert.equal(parseGfxFlags('?houses=1', true).houseArt, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?houses=legacy', false)), ['houseArt=false'])
})

test('?groundtone=off devuelve el suelo sin tono por distrito, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).groundTone, true)
  assert.equal(parseGfxFlags('?groundtone=off', false).groundTone, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?groundtone=off', false)), ['groundTone=false'])
})

test('?air=legacy devuelve la niebla plana de 0.2.3, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).air, 'on')
  assert.equal(parseGfxFlags('?air=legacy', false).air, 'legacy')
  // One position for the fuse: anything else is what ships.
  assert.equal(parseGfxFlags('?air=off', true).air, 'on')
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?canon&air=legacy', false)), ['air=legacy'])
})

test('?sky=lite devuelve las nubes planas de 0.2.3, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).skyLite, false)
  assert.equal(parseGfxFlags('?sky=lite', false).skyLite, true)
  assert.equal(parseGfxFlags('?canon&sky=lite&capture', true).skyLite, true)
  // One position only: anything else is what ships.
  assert.equal(parseGfxFlags('?sky=full', true).skyLite, false)
  assert.equal(parseGfxFlags('?sky=', true).skyLite, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?sky=lite', false)), ['skyLite=true'])
})

test('?hours=legacy devuelve el día de la candidata 0.2.4, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).hours, 'on')
  assert.equal(parseGfxFlags('?hours=legacy', false).hours, 'legacy')
  assert.equal(parseGfxFlags('?canon&hours=legacy&capture', true).hours, 'legacy')
  // One position for the fuse: anything else is what ships.
  assert.equal(parseGfxFlags('?hours=off', true).hours, 'on')
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?hours=legacy', false)), ['hours=legacy'])
})

test('?seasons=legacy devuelve las estaciones de la RC 0.2.4, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).seasons, 'rc')
  assert.equal(parseGfxFlags('?seasons=legacy', false).seasons, 'legacy')
  assert.equal(parseGfxFlags('?canon&seasons=legacy&capture', true).seasons, 'legacy')
  // One position only: anything else is what ships.
  assert.equal(parseGfxFlags('?seasons=off', true).seasons, 'rc')
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?seasons=legacy', false)), ['seasons=legacy'])
})

test('?groundfar=legacy devuelve el moteado medio sin fundido a lo lejos, para cualquiera', () => {
  assert.equal(parseGfxFlags('', false).groundFar, true)
  assert.equal(parseGfxFlags('?groundfar=legacy', false).groundFar, false)
  assert.equal(parseGfxFlags('?groundfar=off', true).groundFar, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?groundfar=legacy', false)), ['groundFar=false'])
})

test('los fusibles del ciego de 0.2.4 (cámara de andén y primer fotograma) tienen una sola posición, para cualquiera', () => {
  const cases: [string, keyof typeof GFX_DEFAULTS, unknown][] = [
    ['?scrub=legacy', 'scrubOnMineral', true],
    ['?soffit=legacy', 'soffitBounce', false],
    ['?kitread=legacy', 'kitReading', false],
    ['?cabnext=off', 'cabNextLabel', false],
    ['?bridgecable=legacy', 'bridgeCableLegacy', true],
    ['?cctv=legacy', 'cctvLegacy', true],
  ]
  for (const [query, key, value] of cases) {
    assert.equal(parseGfxFlags('', false)[key], GFX_DEFAULTS[key], key)
    assert.equal(parseGfxFlags(query, false)[key], value, query)
    assert.deepEqual(activeGfxFlags(parseGfxFlags(query, false)), [`${key}=${String(value)}`], query)
    // Anything else is what ships: a typo must not become a third configuration.
    assert.equal(parseGfxFlags(query.replace(/=.*/, '=1'), true)[key], GFX_DEFAULTS[key], query)
  }
})

test('el relleno de la cara en sombra es de opt-in: apagado salvo ?facadefill=on', () => {
  assert.equal(GFX_DEFAULTS.facadeFill, false)
  assert.equal(parseGfxFlags('', false).facadeFill, false)
  assert.equal(parseGfxFlags('?facadefill=on', false).facadeFill, true)
  assert.equal(parseGfxFlags('?canon&capture&facadefill=on', true).facadeFill, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?facadefill=on', false)), ['facadeFill=true'])
  // A typo, or the old spelling, is what ships.
  assert.equal(parseGfxFlags('?facadefill=1', true).facadeFill, false)
  assert.equal(parseGfxFlags('?facadefill=legacy', true).facadeFill, false)
})

test('los fusibles de la segunda reunión de diseño nacen encendidos y tienen una sola posición, para cualquiera', () => {
  const cases: [string, keyof typeof GFX_DEFAULTS][] = [
    ['?kanban=off', 'kanban'],
    ['?fabric=off', 'fabric'],
    ['?towergrid=legacy', 'towerGrid'],
    ['?neonatlas=off', 'neonAtlas'],
    ['?groves=off', 'groves'],
    ['?ridge=legacy', 'ridge'],
    ['?crowns=legacy', 'crowns'],
    ['?terminalfix=legacy', 'terminalFix'],
    ['?nightground=legacy', 'nightGround'],
    ['?greentone=legacy', 'greenTone'],
  ]
  for (const [query, key] of cases) {
    assert.equal(GFX_DEFAULTS[key], true, key)
    assert.equal(parseGfxFlags('', false)[key], true, key)
    assert.equal(parseGfxFlags(query, false)[key], false, query)
    assert.equal(parseGfxFlags(`?canon&capture&${query.slice(1)}`, true)[key], false, query)
    assert.deepEqual(activeGfxFlags(parseGfxFlags(query, false)), [`${key}=false`], query)
    // A typo is what ships, not a third configuration.
    assert.equal(parseGfxFlags(query.replace(/=.*/, '=1'), true)[key], true, query)
  }
  // The streets (D2-5) fell at their own gates: the fuse is reserved, off, and a log
  // header never claims them. `?streets=off` is what ships anyway.
  assert.equal(GFX_DEFAULTS.streets, false)
  assert.equal(parseGfxFlags('?streets=off', false).streets, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?fabric=off&streets=off', false)), ['fabric=false'])
})

test('los fusibles de la tercera reunión (cabina y techo del tren) devuelven la cabina y el tren de la RC, para cualquiera', () => {
  // The bake ships as legacy (its blind A/B did not pass); the built ceiling ships on.
  assert.equal(GFX_DEFAULTS.cabBake, 'legacy')
  assert.equal(GFX_DEFAULTS.cabCeil, true)
  assert.equal(parseGfxFlags('', false).cabBake, 'legacy')
  assert.equal(parseGfxFlags('?cabbake=on', false).cabBake, 'on')
  assert.equal(parseGfxFlags('?cabbake=off', true).cabBake, 'legacy')
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?cabbake=on', false)), ['cabBake=on'])
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?cabbake=legacy', false)), [])
  const cases: [string, 'cabCeil' | 'cabFinish' | 'rideMotion' | 'trainRoof'][] = [
    ['?cabceil=legacy', 'cabCeil'],
    ['?cabfinish=legacy', 'cabFinish'],
    ['?ride=off', 'rideMotion'],
    ['?trainroof=off', 'trainRoof'],
  ]
  for (const [query, key] of cases) {
    assert.equal(parseGfxFlags('', false)[key], true, key)
    assert.equal(parseGfxFlags(query, false)[key], false, query)
    assert.equal(parseGfxFlags(query.replace(/=.*/, '=1'), true)[key], true, query)
    assert.deepEqual(activeGfxFlags(parseGfxFlags(query, false)), [`${key}=false`], query)
  }
  // The hour's tint did not pass two signed conditions at once (hue ≤ 10° and ΔE ≥ 3):
  // it is opt-in, and anything but `on` — the old `off` included — is what ships.
  assert.equal(GFX_DEFAULTS.cabSky, false)
  assert.equal(parseGfxFlags('', false).cabSky, false)
  assert.equal(parseGfxFlags('?cabsky=on', false).cabSky, true)
  assert.equal(parseGfxFlags('?cabsky=off', true).cabSky, false)
  assert.equal(parseGfxFlags('?cabsky=1', true).cabSky, false)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?cabsky=on', false)), ['cabSky=true'])
  // Both positions of the cab's two fuses can be asked for by name, whichever is the default.
  assert.equal(parseGfxFlags('?cabbake=on', false).cabBake, 'on')
  assert.equal(parseGfxFlags('?cabceil=on', false).cabCeil, true)
  assert.equal(parseGfxFlags('?cabbake=legacy&cabceil=legacy', true).cabCeil, false)
  // The whole cab of the release candidate in one link, as the acta promises Rubén.
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?cabbake=legacy&cabceil=legacy', false)), ['cabCeil=false'])
})

test('los fusibles de la cuarta reunión: cinco nacen encendidos y la vista de cabina no la decide la URL salvo que lo diga', () => {
  const cases: [string, 'fabricTall' | 'facadeFamilies' | 'nearRow' | 'nearRowNight' | 'parcels'][] = [
    ['?fabrictall=off', 'fabricTall'],
    ['?facadefam=off', 'facadeFamilies'],
    ['?nearrow=off', 'nearRow'],
    ['?nearrownight=off', 'nearRowNight'],
    ['?parcels=off', 'parcels'],
  ]
  for (const [query, key] of cases) {
    assert.equal(GFX_DEFAULTS[key], true, key)
    assert.equal(parseGfxFlags('', false)[key], true, key)
    assert.equal(parseGfxFlags(query, false)[key], false, query)
    assert.equal(parseGfxFlags(`?canon&capture&${query.slice(1)}`, true)[key], false, query)
    // `?parcels=off` also takes the declared ground with it (the fifth meeting's `lots5` is painted by the parcels): the header says both.
    assert.deepEqual(activeGfxFlags(parseGfxFlags(query, false)).filter((f) => f !== 'lots5=false'), [`${key}=false`], query)
    assert.equal(parseGfxFlags(query.replace(/=.*/, '=1'), true)[key], true, query)
  }
  // The cab view: 'auto' means the URL said nothing and the player's own choice decides.
  assert.equal(GFX_DEFAULTS.cabView, 'auto')
  assert.equal(parseGfxFlags('', false).cabView, 'auto')
  assert.equal(parseGfxFlags('?cabview=wide', false).cabView, 'wide')
  assert.equal(parseGfxFlags('?cabview=classic', true).cabView, 'classic')
  assert.equal(parseGfxFlags('?cabview=amplia', true).cabView, 'auto')
  // Either explicit value travels in the log header: both differ from 'auto'.
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?cabview=classic', false)), ['cabView=classic'])
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?cabview=wide', false)), ['cabView=wide'])
})

test('los fusibles de la quinta reunión: diez, cada uno con su parámetro y leídos en sus dos posiciones', () => {
  const cases: [string, string, keyof typeof GFX_DEFAULTS][] = [
    ['rowlife', 'off', 'rowLife'],
    ['rowcars', 'off', 'rowCars'],
    ['rownight', 'off', 'rowNightLit'],
    ['facstatic', 'legacy', 'facadeStatic'],
    ['facdepth', 'off', 'facadeDepth'],
    ['kanbantext', 'off', 'kanbanText'],
    ['parcelfast', 'legacy', 'parcelFast'],
    ['lots', 'legacy', 'lots5'],
    ['sode', 'off', 'sodeKanban'],
    ['street', 'off', 'streetLife'],
  ]
  // What a flag needs to mean anything: the lit windows need the dressed houses, the declared ground the fast parcels.
  const needs: Partial<Record<keyof typeof GFX_DEFAULTS, string>> = { rowNightLit: 'rowlife=on', lots5: 'parcelfast=on' }
  for (const [name, off, key] of cases) {
    const base = needs[key] ? `${needs[key]}&` : ''
    assert.equal(parseGfxFlags('', false)[key], GFX_DEFAULTS[key], key)
    assert.equal(parseGfxFlags(`?${base}${name}=${off}`, false)[key], false, name)
    assert.equal(parseGfxFlags(`?${base}${name}=on`, false)[key], true, name)
    assert.equal(parseGfxFlags(`?canon&capture&${base}${name}=${off}`, true)[key], false, name)
    // Anything else is the shipped side: a typo is never a third configuration.
    assert.equal(parseGfxFlags(`?${name}=1`, false)[key], GFX_DEFAULTS[key], name)
  }
  // The published name of the strip's night albedo moved: `?rownight` is the houses' lit windows and nothing else.
  assert.equal(parseGfxFlags('?rownight=off', false).nearRowNight, true)
  assert.equal(parseGfxFlags('?rowlife=on&nearrownight=off', false).rowNightLit, GFX_DEFAULTS.rowNightLit)
  // A flag says what is DRAWN, so the PerfLog header cannot claim a ground or a window the build does not paint.
  assert.equal(parseGfxFlags('?lots=on&parcelfast=legacy', false).lots5, false)
  assert.equal(parseGfxFlags('?lots=on&parcels=off', false).lots5, false)
  assert.equal(parseGfxFlags('?rownight=on&rowlife=off', false).rowNightLit, false)
  assert.equal(parseGfxFlags('?rowlife=on&nearrow=off', false).rowLife, false)
  assert.equal(parseGfxFlags('?rowlife=on&rownight=on&nearrow=off', false).rowNightLit, false)
  assert.equal(parseGfxFlags('?rowcars=on&nearrow=off', false).rowCars, false)
  assert.equal(parseGfxFlags('?rowcars=on&parcels=off', false).rowCars, false)
  assert.equal(parseGfxFlags('?rowcars=on', false).rowCars, true)
  // The painted depth of the facade is the one fuse of the train that ships OFF, and compiled out: measured, it costs a
  // tenth of the frame wherever facades fill it. It needs what it is painted over and the per-building answer.
  assert.equal(GFX_DEFAULTS.facadeReveal, false)
  assert.equal(parseGfxFlags('', false).facadeReveal, false)
  assert.equal(parseGfxFlags('?facreveal=on', false).facadeReveal, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?facreveal=on', false)), ['facadeReveal=true'])
  assert.equal(parseGfxFlags('?facreveal=on&facdepth=off', false).facadeReveal, false)
  assert.equal(parseGfxFlags('?facreveal=on&facstatic=legacy', false).facadeReveal, false)
  assert.equal(parseGfxFlags('?facreveal=1', false).facadeReveal, false)
  // Everything of the fifth meeting off at once is exactly the ten, and nothing leaks into another fuse.
  const allOff = parseGfxFlags('?rowlife=off&rowcars=off&rownight=off&facstatic=legacy&facdepth=off&kanbantext=off&parcelfast=legacy&lots=legacy&sode=off&street=off', false)
  for (const [, , key] of cases) assert.equal(allOff[key], false, key)
  const fifth = new Set(cases.map((c) => c[2] as string))
  assert.deepEqual(activeGfxFlags(allOff).filter((f) => !fifth.has(f.split('=')[0])), [])
})

test('personajes en 2D con vida: tres fusibles, cada uno en sus dos posiciones; las figuras 3D de prueba nacen apagadas', () => {
  assert.equal(GFX_DEFAULTS.npc3d, false)
  assert.equal(GFX_DEFAULTS.npcLife, true)
  assert.equal(GFX_DEFAULTS.schoolKids, true)
  const cases: [string, keyof typeof GFX_DEFAULTS][] = [['npc3d', 'npc3d'], ['npclife', 'npcLife'], ['kids', 'schoolKids']]
  for (const [name, key] of cases) {
    assert.equal(parseGfxFlags('', false)[key], GFX_DEFAULTS[key], name)
    assert.equal(parseGfxFlags(`?${name}=on`, false)[key], true, name)
    assert.equal(parseGfxFlags(`?${name}=off`, false)[key], false, name)
    assert.equal(parseGfxFlags(`?canon&capture&${name}=${GFX_DEFAULTS[key] ? 'off' : 'on'}`, true)[key], !GFX_DEFAULTS[key], name)
    // A typo is the shipped side, never a third configuration.
    assert.equal(parseGfxFlags(`?${name}=1`, false)[key], GFX_DEFAULTS[key], name)
    assert.deepEqual(activeGfxFlags(parseGfxFlags(`?${name}=${GFX_DEFAULTS[key] ? 'off' : 'on'}`, false)), [`${key}=${!GFX_DEFAULTS[key]}`])
  }
})


test('rodeo de quien baja y sube (?walkaround): apagado por defecto, se enciende con on, una errata es lo publicado', () => {
  assert.equal(GFX_DEFAULTS.walkAround, false)
  assert.equal(parseGfxFlags('', false).walkAround, false)
  assert.equal(parseGfxFlags('?walkaround=on', false).walkAround, true)
  assert.equal(parseGfxFlags('?walkaround=off', false).walkAround, false)
  assert.equal(parseGfxFlags('?walkaround=1', false).walkAround, false)
  assert.equal(parseGfxFlags('?canon&capture&walkaround=on', true).walkAround, true)
  // It travels in the PerfLog header like every fuse: on is the one active flag.
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?walkaround=on', false)), ['walkAround=true'])
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?walkaround=off', false)), [])
  // Independent of the life and the children: neither turns it on or off.
  assert.equal(parseGfxFlags('?walkaround=on&npclife=off&kids=off', false).walkAround, true)
  assert.equal(parseGfxFlags('?npclife=off&kids=off', false).walkAround, false)
})

test('el pase de Tokio–Yokohama puede desactivarse en la misma URL de prueba', () => {
  assert.equal(GFX_DEFAULTS.departure, true)
  assert.deepEqual(activeGfxFlags(parseGfxFlags('?canon&departure=legacy', false)), ['departure=false'])
})

test('facade shading can be compared without enabling the optional parallax shader', () => {
  const url = '?canon&capture&facshade=off'
  assert.deepEqual(activeGfxFlags(parseGfxFlags(url, true)), ['facadeShade=false'])
  assert.equal(parseGfxFlags('?facshade=on', true).facadeReveal, false)
  assert.equal(playerGfxFlags(url).facadeShade, true)
})

test('los enlaces antiguos de pruebas no cambian la versión pública', () => {
  const lab = '?tester=1&canon&capture&dpr=3&cabfinish=legacy&jingles=legacy&walkaround=on'
  assert.deepEqual(playerGfxFlags(lab), GFX_DEFAULTS)
  assert.deepEqual(playerGfxFlags(lab + '&cabview=classic&ride=off'), {
    ...GFX_DEFAULTS, cabView: 'classic', rideMotion: false,
  })
})
