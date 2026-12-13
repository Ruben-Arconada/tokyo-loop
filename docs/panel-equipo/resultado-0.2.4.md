# Resultado del panel — Japan Loop 0.2.4 (release candidate gráfica)

Fecha: 2026-12-01. Umbral acordado: **8 = publicar con orgullo**. Consenso
requiere siete notas ≥ 8. Dos rondas.

| perfil | ronda 1 | ronda 2 | lecturas que da por cerradas | etiqueta |
|---|---:|---:|---|---|
| Aiko Tanabe · dirección creativa | 8 | 8 | 2, 3, 4 | ninguna |
| Marco Ferretti · rendimiento | 7,5 | 8 | 2, 3, 4 | ninguna |
| Yui Sakamoto · arte | 8 | 8 | 2, 3 | ninguna |
| Diego Reyes · sonido | 8 | 8 | 2, 3, 4 | ×3 |
| Haruto Endo · rigor ferroviario | 8 | 8 | 2, 3, 4 | ninguna |
| Lena Vogt · UX | 8 | 8 | — | ninguna |
| Sam Okafor · producción | 7 | 8 | — | ninguna |

**Resultado: CONSENSO 7/7 para publicarla como release candidate.** (Esta tabla es la de la PRIMERA candidata; la segunda entrega, que es lo publicado hoy, tiene su propia sección más abajo.)

**Etiqueta: NINGUNA.** «×4» era el objetivo del ciclo y sigue siéndolo. La
prueba a ciegas del propio acta (más abajo) da una mediana de **×1,8**. Por la
regla del acta (§2.5) no se declara: las dos sondas físicas no se han corrido,
la lectura 1 no cierra por la letra y una puerta del presupuesto no pasa. Seis
de siete jueces dicen «ninguna»; uno, «×3». Ninguna pantalla ni nota de versión
dice «×4» ni «×3».

## Segunda entrega de la candidata (tandas 2 y 4) — 2026-12-01

Lo de arriba es la primera candidata (`6679b89`, ×1,8). Después hubo dos
reuniones de diseño más, dos trenes de paquetes y dos rondas de aceptación.
Lo que se publica ahora es ese árbol.

| | Primera candidata | Tanda 2 | **Tanda 4 (lo publicado)** |
|---|---:|---:|---:|
| Magnitud a ciegas frente a 0.2.3 (vista por defecto) | ×1,8 | ×2,2 | **×2,5** |
| …con la vista de cabina amplia (opción de Pausa) | — | — | ×2,5 |
| Preferencias en 13 parejas × 7 | 91 de 91 | 91 de 91 | 91 de 91 |
| Panel de aceptación | 7 × 8 | 7 × 7–7,5 (no pasó) | **7 × 8, sin bloqueos** |
| Etiqueta | ninguna | ninguna | **ninguna** |

**Qué trae** (cada cosa con su fusible de URL, `docs/SISTEMAS-0.2.4.md` §9–§21):
frente de calle alto con bajo comercial y torre; cinco familias de fachada con
rótulos de energía propia y barrios de neón encendidos de noche; una franja de
casas, 物置, 蔵, muros y setos junto a la valla; arrozales con agua, huertos y
solares en el suelo; techo del tren y tercio superior de la cabina fabricados;
tejido urbano, cordillera y bosquetes; una **vista de cabina amplia** como
opción en Pausa (la clásica sigue por defecto). Y dos fallos que Rubén vio
jugando, corregidos: los carteles de estación en blanco si no se paraba, y el
saludo del empleado del andén fuera del parabrisas.

**Qué NO es.** No es ×4 ni ×3: es ×2,5 medido a ciegas, y entre dos sesiones
del mismo instrumento esa cifra se mueve ±3. La sesión 8 no confirma que la
vista amplia valga más que la clásica (la 7 daba 22 y 28; la 8, 25 y 25).

**Qué no pasa, publicado tal cual:**

| Puerta | Resultado |
|---|---|
| Las dos sondas físicas en iPhone | **Sin correr.** Ahora también con la vista amplia |
| Orden de las horas del día (≥ 6 de 7) | 0 de 7 en Takayama y en Nagoya: mañana y tarde se confunden |
| Lado del sol en el fotograma de arranque (≥ 5 de 7) | 3 de 7 |
| Familias en la cámara de andén (≥ 9 de 12) | 5 jueces de 7 |
| Suelo de contraste de los carteles | 163 de 170 lecturas; las 7 restantes, deriva de 0,01 a 0,17 |
| «Ningún rótulo en el rect ampliado del tablero» | 0 en los carteles de aproximación de la tabla de 170 lecturas; medidos aparte a 24 u, 52 px de neón lejano tras el cartel de 100 de Dōtonbori y 25–32 px tras el de Hiroshima; ≤ 26 px tras el cartel del maquinista en 5 estaciones; la 駅名標 a 8,6 u, artefacto de la medida (firma Haruto) |
| GPU de escritorio, cabina a mediodía | +11–12 % sobre la primera candidata (≈ ×1,3 sobre 0.2.3); ningún teléfono lo ha medido |
| Tiempo de construcción de la franja (≤ 40 ms) y ALU por píxel de las parcelas (≤ 30) | ≈ 73 ms y 150–200: decide la sonda; `buildMs` lo trae en cada log |
| Susukino y Nishiki | No cambian de familia de fachada en esta tanda |
| Hito de Kamakura | La torre roja queda tapada por la fila nueva (antes se veía entera) |
| Tokio, cámara de andén | Un 畑 de surcos pegado al andén de la terminal |
| Sonido | La calle de Dōtonbori está encendida y sigue muda |

Si una sonda suspende: de noche `?fabrictall=off` → `?facadefam=off`; a
mediodía `?parcels=off` → `?nearrow=off`; después `?cabceil=legacy` y la
escalera del acta C2. En la vista amplia, antes que nada, volver a la clásica.

Actas y números de esta segunda entrega: `acta-diseno-0.2.4-ronda2.md`,
`-ronda3.md`, `-ronda4.md`; `aceptacion-tanda2.md`, `aceptacion-tanda4.md`;
`informe-integracion-tanda2.md`, `informe-integracion-tanda4.md`;
`ciego-0.2.4-sesion-6…8/`; `docs/rc/rc-0.2.4/cost-table-tanda4.json` y
`tableros-tanda4.json`; `certificacion-movil-0.2.4.md`.

**Decisiones nuevas que se elevan a Rubén:** la vista de cabina por defecto
(los siete: la amplia solo si pasa las sondas, y la sesión 8 ya no dice que
valga más); y si los carteles colgantes de «のりば» pasan a llevar el nombre de
la estación (seis lo condicionan a su respuesta; Aiko no los cambiaría).

## Tercera entrega de la candidata (tanda 5) — 2026-12-01

La quinta reunión respondió por unanimidad que un 40 a ciegas no sale de
paquetes como estos, y aun así aprobó una tanda más con una regla nueva: no
puede costar más GPU de escritorio que lo publicado. Resultado, medido:

| | Tanda 4 (`ed1fc43`) | **Tanda 5** |
|---|---:|---:|
| Magnitud a ciegas frente a 0.2.3, vista clásica | ×2,5 (sesión 8) | **×2,2** (sesión 9) — sin cambio: el instrumento varía ±0,3 |
| …con la vista de cabina amplia | ×2,5 | ×3,0 |
| Frente a la entrega anterior, a ciegas (5 jueces) | — | la prefieren 45, a la anterior 0, igual 20; cambia a la primera en 2 de 13 poses; ninguna empeora |
| GPU de escritorio frente a la entrega anterior | — | mediodía +1,0 % (ruido) · noche en ciudad −1,0 % |
| Panel de aceptación | 7 × 8 | **7 × 8, sin bloqueos** |
| Etiqueta | ninguna | **ninguna** |

**Qué trae encendido:** el borde de calle de Susukino terminado (toldos,
escaparates, marcos, balcones); rótulos de comercio con letra; 袖看板 con halo
en las calles de neón; gente y bicis en las aceras y un rumor de calle; el
HUD de la vista de cabina amplia colocado alrededor del pupitre; filas de
opciones accesibles. **Qué arregla:** el primer render salía sin edificios;
un arranque que podía fallar; las rocas de Enoshima, que se leían como una
mancha negra; y un sobrecoste del 10 % de GPU en ciudad que nadie había visto
(el hueco de ventana pintado, que se pagaba con su fusible apagado).
**Qué deja apagado, con su fusible:** el barrio vestido y su noche, los coches,
los solares con uso y el hueco pintado — porque no se veían, o porque
costaban. Todo, con sus números, en `informe-integracion-tanda5.md` y
`aceptacion-tanda5.md`.

**El ×4 sigue sin alcanzarse**, y la tanda confirma lo que el equipo dijo antes
de hacerla: más paquetes de este tipo no mueven la medida. Lo que queda para
acercarse es otra clase de trabajo — edificios modelados y texturizados, luz
nocturna que toque el suelo, tráfico — y decidirlo corresponde a Rubén
después de sus sondas.

## La prueba a ciegas del acta: cuánto es, de verdad

El acta define la etiqueta con una prueba a ciegas (§2.5): parejas
antes/después sin etiqueta y en orden barajado, **estimación de magnitud con la
peor imagen en 10 (objetivo: mediana ≥ 40, es decir, ×4)**, y las pruebas de
orden y de nombre de cada lectura. Se corrió después del consenso, con los
siete perfiles y sin más contexto que las imágenes. Material, claves y
respuestas: `docs/panel-equipo/ciego-0.2.4*/`.

| Prueba (puerta del acta) | Sesión 1 (lo publicado como `35d7a8a`) | Sesión 2 (tras la tanda de arreglos) |
|---|---|---|
| Preferencia en 13 parejas × 7 jueces | **91 de 91 por la versión nueva** | **91 de 91** |
| **Estimación de magnitud (objetivo ≥ 40)** | **mediana 18 → ×1,8** (por juez, 16–18) | **mediana 18 → ×1,8** (por juez, 16–22) |
| Mediana por lectura (≥ +1 en las cuatro) | +2 · +1 · +1 · +2 | +2 · +2 · +1 · +2 |
| Parejas con alguna lectura en negativo (0) | 1: el atardecer de Kiyomizu desde fuera | 0 |
| Ordenar tres tiras de velocidad (≥ 6 de 7) | 7 de 7 | 7 de 7 |
| Familia de estación llegando al andén (≥ 5 de 6) | los 7 jueces, 6 de 6 | los 7 jueces, 6 de 6 |
| Distinguir a ciegas las dos noches (≥ 5 de 7) | 7 de 7 | 7 de 7 |
| Nombrar las cuatro estaciones del año (≥ 6 de 7) | **0 de 7** (primavera = verano) | **5 de 7** |
| Familia en la cámara de andén monocroma (≥ 9 de 12) | 3 jueces de 7 llegan | 3 jueces de 7 llegan |
| Ordenar las siete horas del día (≥ 6 de 7) | **2 de 7 y 0 de 7** | **2 de 7 y 2 de 7** |
| Fotograma de arranque en 3 s: grava · plantas · lado del sol (≥ 5 de 7) | 7 · 6 · 7 | 7 · 6 · **0** (regresión, ver abajo) |

**Lo que dice, sin adornos.** Los siete prefieren la candidata en todas las
comparaciones y las cuatro lecturas mejoran. Pero su propia estimación es de
**×1,8, no ×4**, y la cifra no se movió con la tanda de arreglos. El ciclo no
ha conseguido lo que su título pedía, y el instrumento que lo dice es el que el
equipo eligió.

### Qué arregló la tanda entre sesiones

- **Primavera ya no es verano**: flores en la hierba, cielo más pálido y nubes
  pequeñas frente a verde hondo, cielo más azul y cúmulos altos (0 → 5 de 7).
- **El atardecer desde fuera** deja de perder contra 0.2.3: los tintes de
  distrito ceden ante la hora y el naranja vuelve.
- **La tarde se ordena sola**: 16:00, 17:30, hora azul y noche salen en su
  orden en todas las respuestas; las luces se encienden antes de la noche y se
  apagan después del amanecer.
- Defectos que vieron en la cámara de andén: el «huso flotando» de Fukuoka (un
  matorral sobre pavimento), la «caja negra» de Dōtonbori, los intradoses de
  marquesina aplastados a negro, el rótulo de cabina que decía YOKOHAMA sin
  decir «próxima».

### La mañana: tres intentos y una vuelta atrás

Ordenar las horas falla por dos motivos distintos. El amanecer y el atardecer
se parecen si no se sabe dónde está el norte, y los jueces ordenan el día por
la temperatura de la luz. Para que las 7:30 quedasen antes del mediodía había
que enfriarlas, y cada intento rompió la otra prueba, la que juzga el primer
fotograma del juego:

| Mañana de las 7:30 | Horas en orden (Takayama · Nagoya) | Arranque: plantas · lado del sol |
|---|---|---|
| Sesión 1 — dorada, la original | 2 · 0 | 6 · **7** |
| Sesión 2 — fría con bruma | 2 · 2 (5 · 4 si no se cuenta la hora azul tomada por alba) | 6 · **0** («día gris») |
| Sesión 3 — fría y despejada | 3 · 0 (se lee como mediodía) | 3 · 1 |
| Sesión 4 — rosa y azul, sol bajo | 3 · 2 | 2 · 2 («plana y lechosa») |
| Sesión 5 — la original, restaurada | 0 · 1 (la mañana cálida se ordena como tarde) | 2 · **6** |

Las sesiones 3 a 5 pidieron además justificar la respuesta y una primera
impresión, y con eso los jueces fueron más estrictos al «contar plantas» (de 6
de 7 a 2 de 7 sobre torres que no han cambiado): esa columna no es comparable
entre sesiones. La del lado del sol sí.

Se restauró la original: un sol bajo y cálido es lo que le dice a un jugador de
dónde viene la luz en los tres primeros segundos, y eso pesa más que una mañana
que se puede confundir con una tarde en una prueba de orden. **La puerta «la
hora se lee» queda sin pasar**, declarada.

### Lo que los jueces dicen que le falta para acercarse al ×4

Repetido en las cinco sesiones, sobre la versión nueva: «llanura vacía», «torres
de cartón», «maqueta antes de pintar». El suelo de los distritos densos es un
solar liso con torres sueltas; el equipo vetó en el acta dibujar calles o
parcelas en el suelo (C13), y es justo lo que más echan de menos. También: el
suelo lejano emborronado en la cámara de andén, copas de cerezo que se leen
como discos, y un barrio de neón sin un solo rótulo de neón a la vista.

## Qué queda demostrado

- Presupuesto contra 0.2.3 (66 poses, `docs/rc/rc-0.2.4/cost-table.json`):
  draws a mediodía ×0,63…×0,87, triángulos ×0,51…×0,55, draws de noche siempre
  por debajo, pase de sombra 11…19 draws y ≤ 64,6k tri en todas las poses,
  texturas 109,6 → 30,0 MiB, programas 107 → 104 con la misma vara.
- Las 30 estaciones con su carcasa: 0 infracciones de contrato; 0 objetos del
  mundo dentro de una estación; 0 postes en un andén.
- Mundo canónico re-capturado tres veces en el ciclo, cada vez con el diff por
  grupos limitado a lo declarado y dos cargas limpias de acuerdo.
- Service worker: los cinco casos, navegando de verdad.
- 693 tests, `tsc` y los dos sabores de build en verde.
- La «Prueba de mediodía» corre entera (454,6 s) en un navegador real.

## Qué NO pasa o no está demostrado (publicado tal cual)

| Puerta | Resultado |
|---|---|
| Las dos sondas físicas en iPhone | **Sin correr.** Las corre Rubén con esta build |
| Valor (≥ 55 % del parabrisas con luma ≥ 110) | Nagoya 54,5 %, Tokio 50,9 %, Takayama 40,3 % (eran 15–27 %) |
| Noche intacta (±10 %) | Dōtonbori +5 % pasa; Nagoya +13 % no |
| Atardecer de Kiyomizu | Pasa desde la cabina; desde la órbita exterior faltan fríos |
| ms de GPU en escritorio, cabina a mediodía (≤ 1,00×) | ×1,17; sin un responsable único (carcasas, casas, lecho de vía) |
| Siluetas de marquesina a 300 u | Se distinguen a 120 u; a 300 u no siempre |
| HUD a 667×375 (≤ 16 %) | 18,1 % ponderado |
| Tests con jueces humanos y vídeo (orden de horas, de velocidad, 3 s, 10 s por cámara) | Sin hacer: solo hay fotogramas fijos |
| Heap en 60 s y p95 de audio contra base | Sin medir |

Si una sonda física falla, la escalera es la del acta C2 (`docs/SISTEMAS-0.2.4.md` §9).

## Correcciones nacidas de las rondas

La revisión no fue ceremonial. Entre las dos rondas se arregló:

1. `quality=low` no aplicaba su cielo ligero (Marco);
2. el pase de sombra pasó de 21–23 draws en dos poses a ≤ 19 en todas, con un
   proxy de sombra para las torres de Nagoya y otro para el conjunto de Fushimi;
3. el suelo nocturno brillaba verde, más claro que el cielo (Yui, Sam);
4. la escalera de fusibles documentada empezaba por un ítem vetado, y los
   documentos presentaban la candidata como «×4» (Sam);
5. la pausa dejaba un siseo de andén fijo; el andén se veía seco bajo la lluvia
   desde su cámara con el tren en el túnel (Diego);
6. botones del menú de pausa por debajo de 44 px, texto de 10 px, horario sin
   signo cuando se va en hora (Lena);
7. el rótulo de estación del maquinista volaba medio metro sobre la vía, y el
   torii de Fushimi estaba a 10 u del andén (Haruto, antes de la ronda 1);
8. las parejas antes/después no eran equivalentes: las trece poses se
   re-dispararon sobre 0.2.3 con el mismo arnés (Sam).

Tras la ronda 2, de los que ya aprobaban: nivel de pausa del andén tomado del
último objetivo y no de `gain.value` (WebKit), con test; `quality=low` fuera de
la escalera (no es un peldaño de uno en uno); paneles de cubierta de Kamakura y
Kobe bajados otra vez — **atenuados, no resueltos**; botón de aplicar calidad a
44 px; cifras de `SISTEMAS-0.2.4.md` igualadas al JSON.

## Decisiones que se elevan a Rubén

1. **Marcas de embarque en los andenes**: entran por defecto (`?boarding=off`
   las quita). El acta (C10) dejaba la decisión en sus manos.
2. **Versión `0.2.4`** a secas, sin sufijo `-rc`, porque la versión del código
   coincide con la etiqueta del chat. Es release candidate por lo que es, no
   por el número.
3. **Idiomas**: inglés (maestro), japonés y español. `docs/tiendas/IDIOMAS.md`.
4. **戸締 → 戸閉** en el testigo de puertas: sin tocar, a la espera de revisor
   nativo y de su decisión.
5. **Elegir estación** se queda como función de jugador (botón en Pausa); las
   herramientas de medida, solo con `?tester=1`.

## Mejoras futuras, no bloqueantes

- Aiko: el pino cono junto a Tokio; ventanas que flotan de noche; urbanismo
  vacío en los distritos densos; medir el atardecer exterior con `?air=legacy`.
- Marco: A/B de `?air=legacy` en la sonda de mediodía; comprobar en el log del
  iPhone que `texUploads` cae solo en parada; unificar la altura de búfer de
  los dos LOD por tamaño proyectado.
- Yui: listón claro en el clerestorio de Kanazawa; jerarquía de Susukino;
  vídeo de 10 s por cámara para el veto de acabado.
- Diego: sondas con sonido activo y clips de portal y de «empieza a llover».
- Haruto: valla trasera de andén, 停止位置目標, banda amarilla única, catenaria
  con sustentador.
- Lena: bajar del 16 % a 667×375; solape del vertical con el velocímetro;
  botones de atmósfera a 44 px en pantallas de menos de 560 px de alto.
- Sam: correr la sonda de escritorio con el sello de build del commit final.

## Evidencia y repetición

- dossier: `docs/panel-equipo/brief-0.2.4.md` (con la sección «RONDA 2»);
- acta de diseño: `docs/panel-equipo/acta-diseno-0.2.4.md`;
- procedimiento reproducible: `docs/panel-equipo/workflow-0.2.4-ronda1.js` y
  `-ronda2.js`;
- capturas: `docs/art-0.2.4/after/`, `base-arnes/` y `before/`;
- números: `docs/rc/rc-0.2.4/` y `docs/rc/base-5fd2cbf/`;
- sistemas y fusibles: `docs/SISTEMAS-0.2.4.md`.

## Lo que tiene que hacer Rubén para cerrar la etiqueta

1. Abrir la PWA en el iPhone y comprobar que Inicio y Pausa muestran
   `0.2.4 · <commit>` del despliegue.
2. Activar las herramientas de tester. En Safari basta abrir la URL con
   `?tester=1`. En la **PWA instalada** esa URL no llega (en iOS no comparte
   almacenamiento con Safari): Menú → Acerca de → **siete toques seguidos
   sobre la línea de versión**; la app se recarga con las herramientas (y
   otros siete las quitan). Después: Pausa → Rendimiento → «🌿 Prueba gráfica»
   (noche) y «☀️ Prueba de mediodía», con sonido, en apaisado. Copiar los dos logs y
   anotar la temperatura.
3. Puertas físicas (acta §2.4): ≥ 59 FPS, p95 ≤ 18,5 ms, ≤ 10 frames > 33 ms,
   programas estables, `texUploads` solo en parada; en la de mediodía,
   `shadowFrames > 0`.
4. Cerrar la app, modo avión, reabrir desde el icono.
