export const meta = {
  name: 'sesion-ciega-024-3',
  description: 'Tercera sesión a ciegas, reducida: ordenar las siete horas del día (dos series) y leer el fotograma de arranque en tres segundos',
  phases: [{ title: 'Sesión a ciegas 3', model: 'opus' }],
}

const DIR = '/Users/clickcom/tokyo-loop/docs/panel-equipo/ciego-0.2.4-sesion-3'
const KEY = args.key

const SCHEMA = {
  type: 'object',
  properties: {
    nombre: { type: 'string' },
    horasTakayama: { type: 'array', items: { type: 'string' }, minItems: 7, maxItems: 7, description: 'las siete letras de la más temprana a la más tardía' },
    horasNagoya: { type: 'array', items: { type: 'string' }, minItems: 7, maxItems: 7 },
    comoLoHasSabido: { type: 'string', description: 'en dos o tres frases: qué pistas has usado para ordenar, y qué pareja de fotogramas te ha costado más' },
    arranque: {
      type: 'object',
      properties: {
        bajoLaVia: { type: 'string' },
        plantasContables: { type: 'boolean' },
        ladoDelSol: { type: 'string', enum: ['izquierda', 'derecha', 'no se lee'] },
        porQue: { type: 'string', description: 'qué te dice el lado del sol (sombras, caras iluminadas, brillo del cielo)' },
        impresion: { type: 'string', description: 'tu primera impresión del fotograma en una frase' },
      },
      required: ['bajoLaVia', 'plantasContables', 'ladoDelSol'],
    },
  },
  required: ['nombre', 'horasTakayama', 'horasNagoya', 'arranque'],
}

const JUDGES = ['Aiko Tanabe', 'Marco Ferretti', 'Yui Sakamoto', 'Diego Reyes', 'Haruto Endo', 'Lena Vogt', 'Sam Okafor']

const PROMPT = (nombre) => `Sesión A CIEGAS (tercera, reducida) del panel de Japan Loop, un simulador de conducción de trenes por un Japón en miniatura. Eres ${nombre}. Es una prueba de percepción: NO hay documentación que leer y NO debes abrir ningún fichero fuera de las dos carpetas que se citan (ni el resto del repositorio, ni git, ni otras capturas: comparar rompería el ciego). Solo la herramienta Read sobre esas imágenes. Los nombres de fichero no significan nada y el orden está barajado. Responde lo que VES.

PRUEBA A — ${DIR}/horas/: siete fotogramas takayama-A…G y siete nagoya-A…G. Cada serie es la misma pose desde la cabina a siete horas distintas de UN MISMO DÍA. La serie empieza con el sol ya salido (no hay ningún fotograma de antes del amanecer) y termina de noche cerrada. Ordena cada serie de la más temprana a la más tardía, y di qué pistas has usado.

PRUEBA B — ${DIR}/arranque/arranque.jpg: el primer fotograma que ve un jugador. Míralo como si tuvieras 3 segundos: ¿qué material hay bajo la vía? ¿se pueden contar plantas en los edificios? ¿de qué lado viene el sol (izquierda, derecha, o no se lee)? Y tu primera impresión en una frase.`

phase('Sesión a ciegas 3')
const raw = await parallel(JUDGES.map((nombre) => () =>
  agent(PROMPT(nombre), { label: `ciego3:${nombre.split(' ')[0].toLowerCase()}`, phase: 'Sesión a ciegas 3', model: 'opus', schema: SCHEMA })))
const votes = raw.filter(Boolean)
const norm = (s) => String(s).trim().toUpperCase().replace(/[^A-Z]/g, '').slice(-1)
const orderOk = (answer, map) => { const hrs = answer.map((l) => map[norm(l)]); return hrs.every((h, i) => h !== undefined && (i === 0 || hrs[i - 1] < h)) }
const horasT = votes.map((v) => ({ juez: v.nombre, orden: v.horasTakayama.map((l) => KEY.horas.takayama[norm(l)]), ok: orderOk(v.horasTakayama, KEY.horas.takayama) }))
const horasN = votes.map((v) => ({ juez: v.nombre, orden: v.horasNagoya.map((l) => KEY.horas.nagoya[norm(l)]), ok: orderOk(v.horasNagoya, KEY.horas.nagoya) }))
const arr = votes.map((v) => ({ juez: v.nombre, ...v.arranque, grava: /grav|balast|piedr|ballast|gravel/i.test(v.arranque.bajoLaVia), solOk: v.arranque.ladoDelSol === 'izquierda' }))
const resumen = { jueces: votes.length, horasTakayamaOk: horasT.filter((x) => x.ok).length, horasNagoyaOk: horasN.filter((x) => x.ok).length, arranque: { grava: arr.filter((x) => x.grava).length, plantas: arr.filter((x) => x.plantasContables).length, sol: arr.filter((x) => x.solOk).length } }
log(`Sesión ciega 3: horas T/N ${resumen.horasTakayamaOk}/${resumen.horasNagoyaOk} · arranque grava ${resumen.arranque.grava} plantas ${resumen.arranque.plantas} sol ${resumen.arranque.sol}`)
return { resumen, horasT, horasN, arr, pistas: votes.map((v) => ({ juez: v.nombre, como: (v.comoLoHasSabido || '').slice(0, 400) })) }
