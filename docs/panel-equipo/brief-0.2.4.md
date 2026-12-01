# Brief de revisión — Japan Loop 0.2.4 (release candidate gráfica; objetivo «×4», etiqueta sin declarar)

Fecha: 2026-12-01. Criterio fijo: **8 = publicar con orgullo**. Consenso solo
si los siete perfiles puntúan ≥ 8; no se regala el 8 ni se mueve la portería.

## Pregunta del pase

El encargo de Rubén: *optimizar, cazar bugs, mejorar los gráficos ×4 con el
equipo de acuerdo, y publicar esto como release candidate; elegir bien los
idiomas para iOS y Google Play.* El equipo firmó en el acta
(`acta-diseno-0.2.4.md`) que «×4» son **cuatro lecturas desde la cabina**, con
puertas numéricas (§2.2), vetos (§2.3) y presupuesto (§2.4):

1. *¿Qué veo?* — materia, valor y encuadre.
2. *¿Dónde estoy?* — identidad de distrito y de estación.
3. *¿Qué hora es?* — luz y aire.
4. *¿A qué velocidad voy?* — ritmo fuera de la vía.

La pregunta para cada juez: **¿pasa esta RC tu parte de las cuatro lecturas sin
romper un veto ni el presupuesto, y la publicarías con orgullo como candidata?**
El acta decía «con 3 de 4 se publica ×3»: di cuántas lecturas ves cerradas.

## Alcance (todo en `rc-0.2.4`, detalle en `docs/SISTEMAS-0.2.4.md`)

- **Bugs y solidez**: interpolación de render, horario por vueltas, andenes que
  se rellenan, audio (niveles por idioma, freno, pausa), cascarón de arranque y
  error, pausa al ocultar, service worker (cinco casos navegados de verdad),
  build de tienda, botón de puertas táctil, escala de la palanca.
- **Idiomas**: inglés (maestro), japonés y español, catálogo tipado, cambio en
  vivo. Investigación en `docs/tiendas/IDIOMAS.md`.
- **Lectura 1**: balasto visible, shader de terreno, tono de suelo por
  distrito, fachadas métricas, casas con vano y planta, encuadre apaisado,
  HUD apaisado, cabina primero en el orden de dibujo.
- **Lectura 3**: trayectoria solar a 35° N, luz con clave/relleno/rebote, hora
  azul, sombras ajustadas, aire (horizonte disuelto, bruma por altura), cúmulos
  con volumen, precalentamiento de shaders.
- **Lectura 2**: StationKit — 27 carcasas + 3 sustratos, seis familias, catorce
  siluetas, capa ferroviaria común (línea de borde, marcas de embarque, vallas
  de fin de andén, 駅名標 del maquinista), Tokio con dos cúpulas.
- **Lectura 4**: corredor ferroviario (valla, canaleta, postes hectométricos),
  postes fuera de los andenes, imagen estable en marcha.

Fuera de alcance por veto del acta: cambio de tone mapper, DPR adaptativo,
detección de dispositivo, cadencia de sombras por defecto, capa alta de nubes,
señales encendidas, reescritura de la catenaria.

## Datos medidos (canónico, 2026-12-01, Mac de desarrollo, 800×370)

Tabla de coste de 33 poses × mediodía y noche contra 0.2.3 (`5fd2cbf`). Las 66
filas de la candidata están en `docs/rc/rc-0.2.4/cost-table.json`; las de la
base, en `docs/rc/base-5fd2cbf/cost-table.json`. Draws y triángulos son
deterministas (tres pasadas idénticas):

| Puerta (§2.4) | Resultado |
|---|---|
| Draws a mediodía ≤ 0,90× por pose | ×0,63…×0,87 (media ×0,75); máximo absoluto 178 |
| Triángulos ≤ 0,75× y ≤ 520k (noche ≤ 0,85×) | mediodía ×0,51…×0,55, máximo 395.582; noche ≤ ×0,65 |
| Draws de noche, diferencia ≤ 0 | ×0,73…×0,99 en las 33 poses (la peor, 146 → 144) |
| Pase de sombra ≤ 70k tri | 49,2k…64,6k (eran ≈ 185k) |
| Pase de sombra ≤ 20 draws | 11…18 en las 33 poses de mediodía y 19 como máximo en las 66 (ronda 2: un proxy de sombra para las seis torres de Nagoya y otro para el conjunto de Fushimi; eran 39 y 47 en 0.2.3) |
| Texturas GPU ≤ base − 30 MiB | 109,6 → 30,0 MiB |
| Programas ≤ base + 6 (mismo barrido, sin precalentar) | 107 → 104 |
| Kit por estación (≤ 2 draws, ≤ 2.800 tri propios + ≤ 300 de capa común, 0 texturas, 0 luces) | 0 infracciones en las 30 |
| Corredor ≤ 4 draws y ≤ 3,5k tri en vista | ≤ 3 draws, ≤ 3.082 tri |

Otras medidas tomadas por los paquetes (cada una con su A/B por bandera):

- Parabrisas a 844×390: 24,9 % → 44,9 % de la pantalla; 0 px de HUD en el 70 %
  central del cristal.
- HUD apaisado con muesca: 22,5 % → 16,6 % de área bruta, 14,0 % ponderada por
  opacidad; todo objetivo táctil ≥ 44×44; texto mínimo 11 px.
- Cara al sol / cara en sombra en Takayama: 1,41 → 2,12 con la sombra legible;
  la sombra de un poste de 7 u gira 90° entre 10:30 y 16:00 y mide 4,5 u a
  mediodía de primavera (10,3 u en invierno; eran 0,4 u, bajo el poste).
- Muro genérico al sol: luma 29 → 111, desviación 1,8 → 18,5.
- Suelo de Nagoya y Takayama: separados > 25 unidades RGB (eran 6).
- Salto de luma en el horizonte: 63 → ≈ 1; tercio inferior de una torre lejana
  53 puntos más cerca de la niebla que el superior (eran 0).
- Color medio del parabrisas dentro del túnel de Otaru a las 13:00, a las
  17:30 y con tormenta: dentro de 2,3/255.
- Diferencia entre frames a 80 km/h de día: suelo 0,4–0,7/255; fachadas ≤ 2,8.
- Service worker: instalación, sin red, actualización, actualización
  interrumpida y conexión colgada (abre de la copia a los 3,0 s) — los cinco
  pasan navegando de verdad; las cachés de los proyectos vecinos sobreviven.
- `npm test`: 692/692; `tsc` y los dos sabores de build (Pages y tienda) en verde.
- Mundo canónico: re-capturado al cierre. Dos cargas limpias en dos navegadores
  distintos coinciden en los ocho valores, y el diff por grupos contra la tabla
  anterior lista solo lo declarado (carcasas, 16 pools legacy retirados,
  corredor, postes y cables, la vegetación y las casas que dejan sitio a las
  estaciones, el torii de Fushimi, el proxy de sombra del neón). Luz, aire,
  cielo, terreno, fachadas y casas no movieron ningún hash.
- Auditoría de encaje: 0 instancias del mundo dentro de una carcasa (eran 60),
  0 postes y 0 vanos de cable atravesando una estación (eran 6 y 19).

## Capturas obligatorias

`docs/art-0.2.4/after/` (esta RC) y **`docs/art-0.2.4/base-arnes/`** (0.2.3
disparada con el MISMO arnés: mismas trece poses, mismos nombres, sin HUD ni
avisos) son las parejas equivalentes. `docs/art-0.2.4/before/` son las trece
originales del diagnóstico, con HUD y el aviso de teletransporte: sirven de
memoria, no de pareja. Además, en `after/`:

1. `B-horas-nagoya-takayama.jpg` — siete horas desde la cabina (7:30, 10:30,
   13:00, 16:00, 17:30, 18:45, 21:30) en una estación densa y una tranquila.
2. `C-D-F-estaciones-del-ano-y-arranque.jpg` — Takayama en verano, otoño,
   invierno y ventisca nocturna; Kiyomizu exterior en la hora azul; Nagoya
   exterior parado; Tokio 16:00; Nara con lluvia; y el **fotograma de arranque**
   (bloque D: Tokio en el marcador, 7:30, primavera; el rótulo de cabina dice
   YOKOHAMA porque en la salida muestra la PRÓXIMA parada).
3. `E-parado-y-cctv.jpg` — parado en el andén y cámara de andén en una estación
   por familia.
4. `30-estaciones-cabina-dia.jpg`, `30-estaciones-cabina-noche.jpg`,
   `30-estaciones-exterior.jpg` — las treinta, en el orden del anillo.
5. `hud-apaisado-en-marcha.jpg`, `hud-vertical-parado.jpg`.

Las capturas son del lienzo real (sin HUD, salvo las dos últimas) a 800×370,
el teléfono apaisado que juzga el acta; las `-4x3` a 640×480. La cámara de
andén es monocroma en el juego por un filtro CSS: en las hojas sale en color.

## Qué juzga cada perfil

- **Aiko** (dirección creativa): las cuatro lecturas en ≤ 3 s desde la cabina;
  el fotograma de arranque; que nada parezca de juguete.
- **Marco** (rendimiento): la tabla de coste contra el código; cero trabajo por
  frame nuevo; que cada fusible exista y funcione.
- **Yui** (arte): valor y paleta por distrito, jerarquía, que cada familia de
  estación se distinga y ninguna desentone junto a las tres autorales.
- **Diego** (sonido): que nada del pase gráfico rompa la sincronía de lo que
  suena (lluvia/raíl mojado, túnel, megafonía); lee `AudioEngine.ts`.
- **Haruto** (rigor ferroviario): tipologías de marquesina, gálibo, capa común
  de andén, postes, ningún símbolo religioso a < 20 u del borde del andén,
  ninguna marca real, acento saturado solo en downtown y youth.
- **Lena** (UX): HUD apaisado y vertical, idiomas, selector de calidad, modo
  tester fuera del camino del jugador; lee `UI.ts` y `style.css`.
- **Sam** (producción): cohesión, verdad de cada afirmación de este documento
  y si la etiqueta «×4» se puede declarar.

## RONDA 2 — respuesta a la primera ronda, objeción por objeción

Ronda 1 (2026-12-01): Aiko 8 · Marco 7,5 · Yui 8 · Diego 8 · Haruto 8 · Lena 8 ·
Sam 7. Sin consenso. Lo que cambió desde entonces está en el commit
«What the team's first review round asked for» y en este documento.

**Marco (7,5) — tres bloqueos.**
1. *`quality=low` no aplicaba su cielo lite.* Cierto: `QUALITY.skyLite` se
   declaraba y nadie lo leía. `Scenery.ts` usa ahora
   `SKY_LITE = GFX.skyLite || QUALITY.skyLite` en sus cinco lecturas.
2. *La tabla de coste no estaba en el repo.* Está: `docs/rc/rc-0.2.4/cost-table.json`
   (66 filas del mismo `__table()`, con su manifiesto).
3. *Tres puertas del §2.4 omitidas.* Medidas y publicadas abajo, pasen o no:
- **ms de GPU en escritorio** (800×370 a DPR 2, tres pasadas de la candidata
     intercaladas con tres de 0.2.3 en la misma sesión; medianas por pose en
     `docs/rc/rc-0.2.4/cost-table.json`):

     | Cámara | Mediodía (RC / base) | Noche (RC / base) |
     |---|---|---|
     | Cabina | **×1,17** — puerta ≤ 1,00×: **NO pasa** (7 de 11 poses por encima) | ×0,78 — puerta ≤ 1,10×: pasa (1 de 11 por encima) |
     | Exterior | ×0,89 | ×1,09 |
     | Andén | ×0,86 | ×1,23 (sin puerta propia; lo que suma es la estación iluminada) |

     Con `?frame=legacy` la cabina de mediodía sale en ×1,18: **no es el
     encuadre, es el arte**. El temporizador de escritorio dispersa ±20 % por
     pose en cabina, así que la cifra vale como media, no pose a pose.
     **Atribución** (una pasada de las 66 poses por fusible, y una ablación
     en la página ocultando partes con el tren parado en andén): ningún fusible
     devuelve por sí solo ese 17 % — todos quedan dentro del ruido de ±7 % entre
     pasadas. Ocultando piezas, lo que más pesa es la suma de cosas pequeñas:
     las carcasas de estación (−9 % al ocultarlas, parado en el andén), las
     casas (−7 %) y el lecho de vía, traviesas y raíles (−6 %; el balasto ni se
     dibujaba en 0.2.3); árboles −3 %, edificios −2 %, anisotropía del balasto,
     nubes, corredor y sombras, dentro del ruido. No hay un arreglo de una
     línea: es contenido nuevo en pantalla. La palabra la tiene la sonda de
     mediodía del iPhone, con la escalera de fusibles preparada.
- **Fases nuevas por frame y sonda de mediodía**: la «☀️ Prueba de mediodía»
     se ha corrido ENTERA en un navegador real (Chrome headless, M2 Pro,
     844×390 a DPR 2; log en `docs/rc/rc-0.2.4/perflog-mediodia-escritorio.json`):
     454,6 s, 54.516 frames, p50 8,3 ms, p95 9,8 ms, p99 10,3 ms; 2 frames
     > 33 ms, los dos en el teletransporte inicial (0,2 s y 0,4 s) y ninguno
     después; programas 155 → 155; `shadowFrames` = todos; los seis segmentos
     (túnel, Nagoya, Takayama × dos mitades) con la misma media, sin deriva.
     Medias por frame: `f:drawdist` 0,006 ms, `f:track` 0,005 ms,
     `f:stationkit` 0,001 ms (puerta ≤ 0,1 ms: pasa); `f:audio` 0,018 ms de
     media y 1,2 ms de máximo. **No medido**: heap en 60 s (el PerfLog no lo
     registra) y el p95 de `f:audio` contra base (la sonda de mediodía no
     existía en 0.2.3: no hay base con la que compararlo). Es un escritorio:
     demuestra que la sonda funciona de principio a fin, no certifica un
     teléfono. El log dice `version 0.2.3 · commit 40344a6` porque el
     servidor de dev hornea ese sello al arrancar y llevaba arrancado desde
     antes: el código que corrió es el de `e3ecff3` (el log contiene
     `f:stationkit`, `f:drawdist` y `f:track`, que no existen en 40344a6).
   Tu mejora de fusionar las seis torres de Nagoya como proyector está hecha
   (y lo mismo para el conjunto de Fushimi): el pase de sombra queda en 11…18
   draws en las 33 poses.

**Sam (7) — tres bloqueos.**
1. *La escalera de fusibles empezaba por la cadencia de sombras, vetada.*
   Corregido en `docs/SISTEMAS-0.2.4.md` y en `AGENTS.md`: es la del acta C2
   (`sky=lite` → `terrain=lite` y `groundtone=off` → `air=legacy` → DPR fijo más
   bajo → `frame=legacy` el último). `?shadowStride` existe para medir y se dice
   expresamente que no es un peldaño.
2. *Los documentos presentaban la candidata como «×4».* Retirado de los títulos
   y del cuerpo. «×4» es el objetivo; la etiqueta no se declara. Ninguna
   pantalla ni nota de versión lo dice.
3. *Parejas no equivalentes y puertas sin número.* Las trece poses se han
   disparado también sobre 0.2.3 con el mismo arnés (`base-arnes/`). Y las
   puertas que faltaban, medidas con `__stats()` en base y candidata:

| Puerta de la lectura 1 | 0.2.3 | RC | ¿Pasa? |
|---|---|---|---|
| Noche intacta, Dōtonbori (parabrisas, ±10 %) | 54,7 | 57,2 | Sí (+5 %) |
| Noche intacta, Nagoya (parabrisas, ±10 %) | 58,4 | 66,2 | **No (+13 %)**: suman la estación iluminada, el corredor bajo el faro y las fachadas; el suelo queda ya más oscuro que el cielo |
| Valor: píxeles con luma ≥ 110 ≥ 55 % — Nagoya 10:30 | 15,6 % | 54,5 % | **No, por medio punto** |
| Valor — Tokio 10:30 | 27,3 % | 50,9 % | **No** |
| Valor — Takayama 10:30 | 26,5 % | 40,3 % | **No** (pradera en luma 85-100) |
| Parabrisas de Nagoya de día ≥ 110 | 69,3 | 113,2 | Sí |
| Atardecer de Kiyomizu desde la cabina: luma ≥ 60, cálidos y fríos ≥ 12 % | 67,4 · 41 % · 1,6 % | 92,7 · 22,8 % · 21,2 % | Sí |
| Atardecer de Kiyomizu desde la órbita exterior | 54,8 · 41 % · 0,0 % | 67,5 · 33,7 % · 0,4 % | **No** (sin fríos) |

   Con la regla del §2.5 («todas las poses menos una»), **la lectura 1 no
   cierra por la letra**: la puerta de valor mejora mucho y no llega.
   Tus mejoras: la versión se fija al publicar (`package.json` y lock); el veto
   sonoro P0 se enuncia como pide Diego (abajo); `AGENTS.md` ya dice
   `localhost` en la receta; `resultado-0.2.4.md` se escribe al cerrar el panel.

**Diego (8).** La pausa baja ahora también `crowdGain`, `stationMurmurGain` y
`roomToneGain` — al 50 %, como la meteorología: más lejos, no en silencio (el
silencio de verdad es el segundo plano); el suelo mojado usa `viewTunnelF` (el andén de Otaru se moja
bajo la lluvia aunque el tren esté en el túnel). **Veto sonoro P0, enunciado
exacto:** `git diff 40344a6..HEAD -- src/audio/ src/data/paClips.ts
src/data/melodies.ts public/audio/pa` solo contiene el arreglo de pausa de
esta ronda (siete líneas en `setGamePaused`); el diff contra `5fd2cbf` NO está
vacío porque el arreglo de bugs de audio (`40344a6`) es anterior al acta y
tiene su commit propio.

**Lena (8).** `--hud-dim-opacity` 0,4 → 0,6; los botones del menú de pausa
miden 44 px; `--text-micro` es 11 px (quedan en 10 px, a sabiendas, `.perf-dump`,
que solo ve el tester, y `.boot-detail` de la pantalla de error; el vertical
deja de ser byte-idéntico a 0.2.3 por esto, a propósito); dentro de ±1 s el horario dice
«±0s»; `IDIOMAS.md` §2.7 al día; la descripción de la página, en inglés.
No hecho: bajar del 16 % a 667×375 y el solape del vertical con el velocímetro.

**Yui (8).** El suelo nocturno ya no brilla verde (multiplicador de color con
la noche; pradera de Takayama a las 21:30 en la hoja B); paneles de Kamakura
y Kobe bajados de valor. No hecho: listón claro en el clerestorio de Kanazawa,
jerarquía de Susukino, vídeo de 10 s por cámara.

**Haruto (8).** Comentario de `sunPath.ts` corregido (72° es decisión de
lectura); la pose «Nagoya exterior» de la hoja se dispara ya parada en Nagoya.
No hecho: valla trasera de andén (no cabe en la capa común de 300 tri),
停止位置目標, banda amarilla única.

**Aiko (8).** El fotograma de arranque (bloque D) está en la hoja C-D-F. La
bruma de suelo desde la órbita exterior se ha aligerado, con poco efecto: el
velo rosa de Kiyomizu es la banda de horizonte. No hecho: el pino cono junto a
Tokio (es vegetación del mundo, vetada en este pase), ventanas flotando de
noche, urbanismo vacío.

## Notas honestas

Lo que NO está demostrado o no se cumple, sin maquillar:

1. **Ningún teléfono ha medido esto.** Las dos sondas físicas (nocturna y la
   nueva de mediodía con pase de sombra) las tiene que correr Rubén en su
   iPhone. El acta condicionaba RC2 a que RC1 pasase sus sondas; se ha
   integrado todo en una sola candidata con un fusible por cambio y una
   escalera de fusibles escrita. Si una sonda falla, se apaga el peldaño, no se
   arregla con ítems vetados.
2. **Puertas de la lectura 1 que no pasan** (tabla de la ronda 2): valor en
   tres poses, noche intacta en Nagoya, atardecer de Kiyomizu desde fuera.
   Y una del presupuesto: **ms de GPU en escritorio, cabina de mediodía ×1,17**
   (puerta ≤ 1,00×), sin un único responsable. La cámara de andén de noche
   sale ×1,23 (sin puerta propia).
3. **Programas**: 104 en el barrido sin precalentar (107 en 0.2.3), pero el
   precalentamiento enlaza unos 140 al cargar a propósito, para que nada se enlace
   conduciendo. La puerta «≤ base + 6» se cumple con la misma vara de medir, no
   con la cifra bruta.
4. **Siluetas a 300 u**: las subvariantes de marquesina se distinguen bien a
   120 u; a 300 u, en un fotograma de 800×370, no siempre (condición C1).
   Se reforzó cumbrera y frontal en la familia terminal; no está medido con
   jueces.
5. **Área de HUD a 667×375**: pasa ≤ 16 % solo sin contar lo atenuado (15,7 %);
   ponderada 18,1 %, bruta 21,6 %. A 852×393 pasa ponderada (14,0 %).
6. **Cobertura de nubes**: la media cumple (≥ 10 % del cielo en «despejado»),
   pero depende de la fase de deriva: en Tokio a las 13:00 hay fotogramas con
   2,5–8 %.
7. **El cielo es más claro y menos saturado** que en 0.2.3 (la cúpula ya
   escribe en el mismo espacio que la niebla); los fotogramas clave no se han
   re-afinado. Desde la órbita exterior al atardecer la bruma de suelo es
   densa. De noche, las ventanas en movimiento dan una diferencia entre frames
   > 3/255 (es movimiento real, no hervor; mejora respecto a 0.2.3).
8. **Tabla de tono por estación** (Uji, Kōyasan, Nara): el acta (C13) decía
   «sin tabla nueva»; el paquete la necesitó porque comparten distrito con
   vecinas que debían verse distintas. Tres filas.
9. **Las pruebas de orden con jueces humanos** del acta (ordenar la serie de
   7 horas, los 3 clips de velocidad, acertar la familia en CCTV) no se han
   hecho con personas ni con vídeo: aquí solo hay fotogramas fijos. Juzgad la
   serie horaria en la hoja B.
10. **戸締 → 戸閉** en el testigo de puertas: sin tocar, pendiente de revisor
    nativo y de Rubén (acta §8.6).
11. **Las marcas de embarque** entran por defecto (`?boarding=off`): el acta
    (C10) dejaba la decisión a Rubén; se le eleva.
12. **No hay 停止位置目標** (marca física de parada) ni gamberros de detalle en
    las viñetas: props de pocos polígonos por presupuesto.
13. **Megafonía**: sigue siendo la de las voces del sistema de macOS. Es un
    bloqueante de TIENDA (licencia), no de esta candidata web; no se ha
    regrabado.
14. **Cámara exterior en estaciones de puerta derecha**: la cubierta tapa el
    tren, como en 0.2.3; ahora la cubierta es mayor.
15. Persiste el aviso deprecado `THREE.Clock`; no nace en este pase.
