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

**Etiqueta: NINGUNA.** «×4» era el objetivo del ciclo y sigue siéndolo. Por la
regla del acta (§2.5) no se declara: las dos sondas físicas no se han corrido,
la lectura 1 no cierra por la letra y una puerta del presupuesto no pasa. Seis
de siete jueces dicen «ninguna»; uno, «×3». Ninguna pantalla ni nota de versión
dice «×4» ni «×3».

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
