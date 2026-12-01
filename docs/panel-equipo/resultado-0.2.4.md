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

**Resultado: CONSENSO 7/7 para publicarla como release candidate.**

**Etiqueta: NINGUNA.** «×4» era el objetivo del ciclo y sigue siéndolo. La
prueba a ciegas del propio acta (más abajo) da una mediana de **×1,8**. Por la
regla del acta (§2.5) no se declara: las dos sondas físicas no se han corrido,
la lectura 1 no cierra por la letra y una puerta del presupuesto no pasa. Seis
de siete jueces dicen «ninguna»; uno, «×3». Ninguna pantalla ni nota de versión
dice «×4» ni «×3».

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
