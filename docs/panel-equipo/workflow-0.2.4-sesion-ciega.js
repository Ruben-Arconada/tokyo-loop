export const meta = {
  name: 'sesion-ciega-024',
  description: 'Sesión a ciegas del acta: los 7 perfiles puntúan 13 parejas sin etiqueta (estimación de magnitud), ordenan horas y velocidades, nombran familias, estaciones del año y el fotograma de arranque',
  phases: [{ title: 'Sesión a ciegas', model: 'opus' }],
}

const DIR = '/Users/clickcom/tokyo-loop/docs/panel-equipo/ciego-0.2.4'
const KEY = args.key

const SCHEMA = {
  type: 'object',
  properties: {
    nombre: { type: 'string' },
    pares: {
      type: 'array', minItems: 13, maxItems: 13,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'dos dígitos, "01".."13"' },
          mejor: { type: 'string', enum: ['x', 'y', 'igual'] },
          magnitud: { type: 'number', description: 'si la peor de las dos vale 10, cuánto vale la mejor (10 = iguales, 20 = el doble de buena, 40 = cuatro veces)' },
          lectura1: { type: 'integer', minimum: -3, maximum: 3, description: '¿Qué veo? (materia, valor, encuadre): cuánto gana la elegida a la otra' },
          lectura2: { type: 'integer', minimum: -3, maximum: 3, description: '¿Dónde estoy? (identidad)' },
          lectura3: { type: 'integer', minimum: -3, maximum: 3, description: '¿Qué hora es? (luz y aire)' },
          lectura4: { type: 'integer', minimum: -3, maximum: 3, description: '¿A qué velocidad voy? (referencias de ritmo junto a la vía)' },
          porque: { type: 'string' },
        },
        required: ['id', 'mejor', 'magnitud', 'lectura1', 'lectura2', 'lectura3', 'lectura4'],
      },
    },
    horasTakayama: { type: 'array', items: { type: 'string' }, minItems: 7, maxItems: 7, description: 'las siete letras de la más temprana a la más tardía' },
    horasNagoya: { type: 'array', items: { type: 'string' }, minItems: 7, maxItems: 7 },
    velocidad: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3, description: 'las tres tiras de la más lenta a la más rápida' },
    arranque: {
      type: 'object',
      properties: {
        bajoLaVia: { type: 'string', description: 'qué material ves bajo la vía, en pocas palabras' },
        plantasContables: { type: 'boolean', description: '¿se pueden contar plantas en los edificios?' },
        ladoDelSol: { type: 'string', enum: ['izquierda', 'derecha', 'no se lee'] },
      },
      required: ['bajoLaVia', 'plantasContables', 'ladoDelSol'],
    },
    cctv: { type: 'array', minItems: 12, maxItems: 12, items: { type: 'object', properties: { id: { type: 'string' }, familia: { type: 'string', enum: ['terminal', 'market', 'urban', 'green', 'bay', 'youth'] } }, required: ['id', 'familia'] } },
    parado: { type: 'array', minItems: 6, maxItems: 6, items: { type: 'object', properties: { id: { type: 'string' }, familia: { type: 'string', enum: ['terminal', 'market', 'urban', 'green', 'bay', 'youth'] } }, required: ['id', 'familia'] } },
    estaciones: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'object', properties: { id: { type: 'string' }, estacion: { type: 'string', enum: ['spring', 'summer', 'autumn', 'winter'] } }, required: ['id', 'estacion'] } },
    noche: { type: 'object', properties: { A: { type: 'string', enum: ['torres-de-oficinas', 'barrio-de-neon'] }, B: { type: 'string', enum: ['torres-de-oficinas', 'barrio-de-neon'] } }, required: ['A', 'B'] },
    defectos: { type: 'array', items: { type: 'string' }, description: 'defectos de acabado que veas en cualquier imagen (objetos flotando, z-fight, doble cubierta, quemados…), con el fichero' },
  },
  required: ['nombre', 'pares', 'horasTakayama', 'horasNagoya', 'velocidad', 'arranque', 'cctv', 'parado', 'estaciones', 'noche'],
}

const JUDGES = ['Aiko Tanabe', 'Marco Ferretti', 'Yui Sakamoto', 'Diego Reyes', 'Haruto Endo', 'Lena Vogt', 'Sam Okafor']

const PROMPT = (nombre) => `Sesión A CIEGAS del panel de Japan Loop (un simulador de conducción de trenes por un Japón en miniatura). Eres ${nombre}. Es una prueba de percepción: NO hay documentación que leer y NO debes abrir ningún fichero fuera de la carpeta ${DIR} (ni el resto del repositorio, ni git, ni otras carpetas de capturas: comparar con ellas rompería el ciego). Solo la herramienta Read sobre las imágenes de esa carpeta. Los nombres de fichero no significan nada y el orden está barajado. Responde lo que VES; si algo no se lee, dilo.

Las cuatro lecturas que el equipo definió para juzgar una imagen desde la cabina:
1. ¿Qué veo? — materia (balasto, muros, suelo), valor (que no sea una imagen turbia) y encuadre (cuánto mundo deja ver el parabrisas).
2. ¿Dónde estoy? — identidad del distrito y de la estación.
3. ¿Qué hora es? — dirección y color de la luz, sombras, aire, cielo.
4. ¿A qué velocidad voy? — referencias junto a la vía que darían ritmo en marcha (vallas, postes, canaleta).

PRUEBA 1 — ${DIR}/pares/: trece parejas par-NN-x.jpg / par-NN-y.jpg. Cada pareja es la MISMA pose en dos versiones del juego; cuál es la nueva está barajado en cada pareja. Para cada pareja: cuál es mejor (x, y o igual); en cada una de las cuatro lecturas, cuánto gana la elegida a la otra (de 0 a +3; negativo si en esa lectura concreta gana la otra); y una ESTIMACIÓN DE MAGNITUD: si la peor de las dos vale 10, ¿cuánto vale la mejor? (10 = iguales, 20 = el doble de buena, 40 = cuatro veces). No hay respuesta esperada: da tu estimación honesta, pareja por pareja.

PRUEBA 2 — ${DIR}/horas/: siete fotogramas takayama-A…G y siete nagoya-A…G, cada serie en la misma pose a siete horas distintas del día. Ordena cada serie de la más temprana a la más tardía.

PRUEBA 3 — ${DIR}/velocidad/: tres tiras tira-A, tira-B, tira-C. Cada tira son cinco fotogramas consecutivos (de arriba abajo, 0,25 s entre uno y otro) desde la cabina, con el pupitre y el tercio central del cristal tapados. Las tres empiezan en el mismo punto y van a velocidades distintas. Ordénalas de la más lenta a la más rápida fijándote solo en lo que se ve por los lados.

PRUEBA 4 — ${DIR}/arranque/arranque.jpg: el primer fotograma que ve un jugador. Míralo como si tuvieras 3 segundos: ¿qué material hay bajo la vía? ¿se pueden contar plantas en los edificios? ¿de qué lado viene el sol?

PRUEBA 5 — ${DIR}/familias-cctv/ (doce imágenes de la cámara de andén, en blanco y negro) y ${DIR}/familias-parado/ (seis desde la cabina llegando al andén). Asigna a cada imagen una de las seis familias de estación por la tipología de su marquesina:
- terminal (distrito de negocios): estructura de ACERO claro. Tres tipos: cercha a dos aguas con lucernario acristalado en la cumbrera sobre una fila de pilares; cubierta en V («mariposa») sobre pilares en Y con canalón central; pórtico plano de acero sobre dos filas de pilares.
- market (barrio tradicional): MADERA oscura con pilares y vigas vistos y cubierta de teja o chapa: a dos aguas sobre dos filas, a un agua apoyada en postes traseros, o a dos aguas con un segundo tejadillo elevado (clerestorio). Farolillos.
- urban (centro): placa PLEGADA de acero oscuro, casi plana, en pliegues; cajas de rótulo iluminadas y un acento de color saturado.
- green: cubierta baja de madera A CUATRO AGUAS con hastial (irimoya), aleros profundos, sobre basas de piedra.
- bay (costa): cobertizo bajo de UNA sola pendiente sobre postes esbeltos, abierto hacia el mar, o BÓVEDA de cañón rebajada; tonos claros.
- youth: cubierta en DIENTE DE SIERRA con lucernarios, o una LÁMINA plana y delgada sobre una sola fila central de pilares; acento saturado.
Hay dos imágenes de cada familia en las de CCTV y una de cada familia en las de cabina, pero no fuerces el reparto si no lo ves: responde lo que leas.

PRUEBA 6 — ${DIR}/estaciones-del-ano/ano-A…D.jpg: la misma pose en las cuatro estaciones del año. Nombra cada una. Y ${DIR}/noche/noche-A.jpg y noche-B.jpg: dos estaciones de noche; una está en un distrito de torres de oficinas y la otra en un barrio joven de neón. Di cuál es cuál.

Por último, anota cualquier defecto de acabado que veas en cualquier imagen (objetos flotando, parpadeo de superficies coincidentes, doble cubierta, zonas quemadas, cortes), con su fichero.`

phase('Sesión a ciegas')
const raw = await parallel(JUDGES.map((nombre) => () =>
  agent(PROMPT(nombre), { label: `ciego:${nombre.split(' ')[0].toLowerCase()}`, phase: 'Sesión a ciegas', model: 'opus', schema: SCHEMA })))
const votes = raw.filter(Boolean)

const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null }
const norm = (s) => String(s).trim().toUpperCase().replace(/[^A-Z]/g, '').slice(-1)

// Pairs: sign everything towards the NEW build.
const perPair = {}
const magnitudes = []
const readings = { 1: [], 2: [], 3: [], 4: [] }
for (const v of votes) for (const p of v.pares) {
  const id = String(p.id).replace(/\D/g, '').padStart(2, '0')
  const k = KEY.pares[id]
  if (!k) continue
  const newSide = k.x === '0.2.4' ? 'x' : 'y'
  const sign = p.mejor === 'igual' ? 0 : p.mejor === newSide ? 1 : -1
  const mag = sign === 0 ? 10 : sign > 0 ? Math.max(10, p.magnitud) : 100 / Math.max(10, p.magnitud)
  const e = (perPair[id] = perPair[id] || { pose: k.pose, prefiereNueva: 0, prefiereVieja: 0, igual: 0, magnitudes: [], l1: [], l2: [], l3: [], l4: [] })
  if (sign > 0) e.prefiereNueva++; else if (sign < 0) e.prefiereVieja++; else e.igual++
  e.magnitudes.push(Math.round(mag * 10) / 10)
  magnitudes.push(mag)
  const s2 = sign === 0 ? 1 : sign
  for (const r of [1, 2, 3, 4]) { const val = s2 * p['lectura' + r]; e['l' + r].push(val); readings[r].push(val) }
}
const pares = Object.keys(perPair).sort().map((id) => {
  const e = perPair[id]
  return { id, pose: e.pose, prefiereNueva: e.prefiereNueva, prefiereVieja: e.prefiereVieja, igual: e.igual, magnitudMediana: median(e.magnitudes), lecturas: [median(e.l1), median(e.l2), median(e.l3), median(e.l4)] }
})

const orderOk = (answer, map) => { const hrs = answer.map((l) => map[norm(l)]); return hrs.every((h, i) => h !== undefined && (i === 0 || hrs[i - 1] < h)) }
const horasT = votes.map((v) => ({ juez: v.nombre, orden: v.horasTakayama.map((l) => KEY.horas.takayama[norm(l)]), ok: orderOk(v.horasTakayama, KEY.horas.takayama) }))
const horasN = votes.map((v) => ({ juez: v.nombre, orden: v.horasNagoya.map((l) => KEY.horas.nagoya[norm(l)]), ok: orderOk(v.horasNagoya, KEY.horas.nagoya) }))
const vel = votes.map((v) => ({ juez: v.nombre, orden: v.velocidad.map((l) => KEY.velocidad[norm(l)]), ok: orderOk(v.velocidad, KEY.velocidad) }))
const arr = votes.map((v) => ({ juez: v.nombre, bajoLaVia: v.arranque.bajoLaVia, grava: /grav|balast|piedr|ballast|gravel/i.test(v.arranque.bajoLaVia), plantas: v.arranque.plantasContables, sol: v.arranque.ladoDelSol, solOk: v.arranque.ladoDelSol === KEY.sol }))
const fam = (list, key) => list.reduce((n, a) => { const id = String(a.id).replace(/\D/g, ''); const k = key[id.padStart(2, '0')] || key[String(Number(id))]; return n + (k && k.familia === a.familia ? 1 : 0) }, 0)
const cctv = votes.map((v) => ({ juez: v.nombre, aciertos: fam(v.cctv, KEY.cctv) }))
const parado = votes.map((v) => ({ juez: v.nombre, aciertos: fam(v.parado, KEY.parado) }))
const famDetail = {}
for (const v of votes) for (const a of v.cctv) { const id = String(a.id).replace(/\D/g, '').padStart(2, '0'); const k = KEY.cctv[id]; if (!k) continue; const e = (famDetail[id] = famDetail[id] || { estacion: k.estacion, familia: k.familia, respuestas: {} }); e.respuestas[a.familia] = (e.respuestas[a.familia] || 0) + 1 }
const paradoDetail = {}
for (const v of votes) for (const a of v.parado) { const id = String(Number(String(a.id).replace(/\D/g, ''))); const k = KEY.parado[id]; if (!k) continue; const e = (paradoDetail[id] = paradoDetail[id] || { estacion: k.estacion, familia: k.familia, respuestas: {} }); e.respuestas[a.familia] = (e.respuestas[a.familia] || 0) + 1 }
const est = votes.map((v) => ({ juez: v.nombre, aciertos: v.estaciones.reduce((n, a) => n + (KEY.estaciones[norm(a.id)] === a.estacion ? 1 : 0), 0) }))
const noche = votes.map((v) => ({ juez: v.nombre, ok: ['A', 'B'].every((l) => (KEY.noche[l] === 'nagoya' ? 'torres-de-oficinas' : 'barrio-de-neon') === v.noche[l]) }))

const resumen = {
  jueces: votes.length,
  magnitudMedianaGlobal: median(magnitudes),
  magnitudPorJuez: votes.map((v) => ({ juez: v.nombre, mediana: median(v.pares.map((p) => { const id = String(p.id).replace(/\D/g, '').padStart(2, '0'); const k = KEY.pares[id]; if (!k) return 10; const newSide = k.x === '0.2.4' ? 'x' : 'y'; return p.mejor === 'igual' ? 10 : p.mejor === newSide ? Math.max(10, p.magnitud) : 100 / Math.max(10, p.magnitud) })) })),
  medianaPorLectura: { 1: median(readings[1]), 2: median(readings[2]), 3: median(readings[3]), 4: median(readings[4]) },
  paresConMedianaNegativa: pares.filter((p) => p.lecturas.some((x) => x < 0) || p.magnitudMediana < 10).map((p) => p.id + ' ' + p.pose),
  horasTakayamaOk: horasT.filter((x) => x.ok).length,
  horasNagoyaOk: horasN.filter((x) => x.ok).length,
  velocidadOk: vel.filter((x) => x.ok).length,
  arranque: { grava: arr.filter((x) => x.grava).length, plantas: arr.filter((x) => x.plantas).length, sol: arr.filter((x) => x.solOk).length },
  cctvJuecesCon9oMas: cctv.filter((x) => x.aciertos >= 9).length,
  paradoJuecesCon5oMas: parado.filter((x) => x.aciertos >= 5).length,
  estacionesJuecesCon4: est.filter((x) => x.aciertos === 4).length,
  nocheOk: noche.filter((x) => x.ok).length,
}
log(`Sesión ciega: magnitud mediana ${resumen.magnitudMedianaGlobal} · lecturas ${JSON.stringify(resumen.medianaPorLectura)} · horas T/N ${resumen.horasTakayamaOk}/${resumen.horasNagoyaOk} · velocidad ${resumen.velocidadOk} · CCTV≥9: ${resumen.cctvJuecesCon9oMas} · parado≥5: ${resumen.paradoJuecesCon5oMas}`)
return { resumen, pares, horasT, horasN, vel, arr, cctv, parado, famDetail, paradoDetail, est, noche, defectos: votes.map((v) => ({ juez: v.nombre, defectos: v.defectos || [] })), porque: votes.map((v) => ({ juez: v.nombre, pares: v.pares.map((p) => ({ id: p.id, mejor: p.mejor, magnitud: p.magnitud, porque: (p.porque || '').slice(0, 200) })) })) }
