export const meta = {
  name: 'reunion-equipo-024-rc',
  description: 'Los 7 perfiles del equipo revisan la release candidate 0.2.4 («gráficos ×4») contra el acta: nota, lecturas cerradas, bloqueos y mejoras',
  phases: [{ title: 'Revisión 0.2.4 · ronda 1', model: 'opus' }],
}

const ROOT = '/Users/clickcom/tokyo-loop'
const BRIEF = `${ROOT}/docs/panel-equipo/brief-0.2.4.md`
const ACTA = `${ROOT}/docs/panel-equipo/acta-diseno-0.2.4.md`
const SIS = `${ROOT}/docs/SISTEMAS-0.2.4.md`
const BEFORE = `${ROOT}/docs/art-0.2.4/before`
const AFTER = `${ROOT}/docs/art-0.2.4/after`

const SCHEMA = {
  type: 'object',
  properties: {
    nombre: { type: 'string' },
    nota: { type: 'number', minimum: 1, maximum: 10 },
    veredicto: { type: 'string' },
    lecturasCerradas: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 4 }, description: 'cuáles de las cuatro lecturas del acta das por cerradas desde tu aspecto' },
    etiquetaX4: { type: 'string', enum: ['x4', 'x3', 'ninguna'], description: 'qué etiqueta se puede declarar honestamente' },
    bloqueos: { type: 'array', items: { type: 'string' }, description: 'lo que impide tu 8, concreto y comprobable (vacío si no hay)' },
    mejoras: { type: 'array', items: { type: 'string' }, description: 'mejoras baratas y concretas, con fichero o captura' },
    comprobado: { type: 'array', items: { type: 'string' }, description: 'qué verificaste tú mismo (capturas miradas, código leído, comandos ejecutados)' },
  },
  required: ['nombre', 'nota', 'veredicto', 'lecturasCerradas', 'etiquetaX4', 'bloqueos', 'mejoras', 'comprobado'],
  additionalProperties: false,
}

const JUDGES = [
  ['Aiko Tanabe', 'Dirección creativa e inmersión',
    'Mira TODAS las capturas de before y after (las trece parejas y las hojas). Juzga las cuatro lecturas en ≤ 3 s desde la cabina, el fotograma de llegada a cada estación y si algo parece de juguete o rompe la inmersión.'],
  ['Marco Ferretti', 'Rendimiento, presupuesto y solidez técnica',
    `Contrasta la tabla de coste del brief con el código: lee gfxFlags.ts, quality.ts, warmup.ts, shadowRig.ts, drawDistance.ts, atmosphere.ts, terrainMaterial.ts, facadeShader.ts, StationKit.ts, stationShells.ts, Trackside.ts. Caza trabajo o alocaciones por frame nuevas, materiales sin customProgramCacheKey y fusibles que no hagan lo que dicen. Puedes ejecutar \`npm test\` y \`npx tsc --noEmit\` en ${ROOT} (solo lectura: no edites nada, no arranques servidores).`],
  ['Yui Sakamoto', 'Arte, paleta y jerarquía',
    'Mira todas las capturas. Juzga valor y paleta por distrito, la jerarquía grande/media/pequeña, que cada familia de estación se distinga de las demás y que ninguna desentone junto a las tres autorales (Susukino, Nishiki, Nara). Lee src/data/stationArt.ts, zoneAmbience.ts (groundTone) y facadeLayout.ts para comprobar que la paleta declarada es la que se ve.'],
  ['Diego Reyes', 'Sonido y sincronía con lo que se ve',
    'No puedes escuchar: lee src/audio/AudioEngine.ts (o donde viva el motor de audio) y los tests de audio. Comprueba que los arreglos de sonido del ciclo están donde el brief dice, que la pausa y el segundo plano silencian de verdad, y que nada del pase gráfico (lluvia y raíl mojado, túnel, hora azul, estaciones nuevas, megafonía por idioma) deja el sonido contando otra cosa que la imagen.'],
  ['Haruto Endo', 'Rigor ferroviario y japonesidad',
    'Mira las hojas de las 30 estaciones, la hoja E y las capturas de cabina. Lee docs/STATIONKIT.md, src/data/stationArt.ts, los seis ficheros de src/game/stationkit/, stationKitRecipe.ts (capa común, DRIVER_BOARD), landmarkLayout.ts y poleLayout.ts. Juzga tipologías de marquesina de andén lateral, gálibo, línea de borde, 点字, marcas de embarque, vallas, 駅名標, postes y catenaria, ausencia de símbolos religiosos a < 20 u del borde del andén, de marcas reales y de alegoría en la cubierta, y el acento saturado solo en downtown y youth.'],
  ['Lena Vogt', 'UX móvil, idiomas y accesibilidad',
    'Mira hud-apaisado-en-marcha.jpg y hud-vertical-parado.jpg y las capturas de cabina. Lee src/ui/UI.ts, src/ui/hudCruise.ts, el bloque html.hud-rc de src/style.css, src/i18n/{index,en,ja,es}.ts, src/tester.ts y docs/tiendas/IDIOMAS.md. Juzga objetivos táctiles, contraste, que el HUD no pise el cristal, el cambio de idioma en vivo, que las herramientas de tester no estorben al jugador y que la elección de idiomas (en maestro, ja, es) sea la correcta para iOS y Google Play.'],
  ['Sam Okafor', 'Producción, cohesión y verdad del release',
    `Comprueba que cada afirmación del brief es verdad y que las «notas honestas» no esconden nada: lee git log --oneline 5fd2cbf..HEAD en ${ROOT}, src/game/worldReferences.ts, docs/SISTEMAS-0.2.4.md y AGENTS.md; puedes ejecutar \`npm test\` (solo lectura: no edites nada). Decide si la etiqueta «×4» se puede declarar, si es «×3», o ninguna, según la regla del acta §2.5, y si esto se publica como release candidate.`],
]

phase('Revisión 0.2.4 · ronda 1')
const results = await parallel(JUDGES.map(([nombre, aspecto, como]) => () =>
  agent(
    `Reunión del equipo de Japan Loop para la release candidate 0.2.4. Eres ${nombre}, uno de los siete perfiles del equipo (src/data/team.ts). Tu aspecto: ${aspecto}.\n\n` +
    `Lee COMPLETO el brief ${BRIEF}; del acta ${ACTA} lee al menos §1.3 (conflictos y vetos), §2 (las cuatro lecturas, sus puertas, los vetos §2.3, el presupuesto §2.4 y la regla §2.5) y lo que firmaste tú; y ${SIS}. ` +
    `Las capturas están en ${BEFORE} (0.2.3) y ${AFTER} (esta candidata): ábrelas con la herramienta Read (son JPEG; las hojas de contactos son grandes, míralas enteras). ` +
    `${como}\n\n` +
    `Reglas de la reunión: trabajas en SOLO LECTURA sobre ${ROOT} (no edites, no hagas commits, no arranques servidores ni navegadores). ` +
    `Puntúa de 1 a 10 tu aspecto. **8 significa «lo publico con orgullo como release candidate»**: ni regales el 8 ni muevas la portería pidiendo otro pase entero. ` +
    `Separa con cuidado un BLOQUEO real (algo roto, falso, vetado o que incumple una puerta que firmaste, comprobable en una captura o en un fichero concreto) de una MEJORA futura. ` +
    `Ten en cuenta lo que el brief declara como no demostrado (las sondas físicas de iPhone las corre Rubén después: esto es una candidata para probar, no la versión de tienda). ` +
    `Di cuáles de las cuatro lecturas das por cerradas desde tu aspecto y qué etiqueta se puede declarar con honestidad. Responde en español, concreto, citando capturas y ficheros.`,
    { label: `juez-024:${nombre.split(' ')[0].toLowerCase()}`, phase: 'Revisión 0.2.4 · ronda 1', model: 'opus', schema: SCHEMA },
  ),
))

const votes = results.filter(Boolean)
const aprobado = votes.length === JUDGES.length && votes.every((v) => v.nota >= 8)
log(`0.2.4 ronda 1: ${votes.map((v) => `${v.nombre.split(' ')[0]} ${v.nota}`).join(' · ')} → ${aprobado ? 'CONSENSO' : 'sin consenso'}`)
return { aprobado, votes }
