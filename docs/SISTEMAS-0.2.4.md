# Sistemas del ciclo 0.2.4 (release candidate gráfica — objetivo «×4»)

Qué entró, dónde vive, qué lo prueba y con qué bandera se apaga. El plan que lo
gobierna es el acta `docs/panel-equipo/acta-diseno-0.2.4.md`; el veredicto del
panel y el estado honesto, en `docs/panel-equipo/resultado-0.2.4.md`. Quien toque
uno de estos sistemas lee su sección antes de editar.

«×4» no es un adjetivo ni una etiqueta de esta versión: es el OBJETIVO que el
equipo definió como **cuatro lecturas desde la cabina** con puertas numéricas
(acta §2) — *¿qué veo?* (materia, valor, encuadre), *¿dónde estoy?*
(identidad), *¿qué hora es?* (luz y aire) y *¿a qué velocidad voy?* (ritmo).
La etiqueta solo se declara con las cuatro lecturas, los vetos limpios, el
presupuesto y **las dos sondas físicas** (acta §2.5). Mientras las sondas no
estén corridas, ninguna nota de versión ni pantalla dice «×4».

## 0. Reglas nuevas que no se pueden olvidar

1. **Todo cambio visual lleva fusible de URL** en `src/game/gfxFlags.ts`
   (interfaz `GfxFlags` + `GFX_DEFAULTS` + `parseGfxFlags`, con test). Se lee una
   vez al arrancar el servidor de desarrollo y sale en
   la cabecera del PerfLog. Tabla completa en §9.
2. **Cielo y niebla viven en el mismo espacio de color.** La cúpula termina en
   `colorspace_fragment` y su banda baja ES el color de la niebla. Lo que se
   tiñe con `horizonColor` y NO convierte a la salida (las nubes) debe pasar
   ese color a espacio de pantalla (`convertLinearToSRGB`) antes de usarlo.
3. **Todo material con `fog: true` pasa por la atmósfera.** `installAtmosphere`
   lo hace al cargar; uno creado después llama a `withAtmosphere(material)`.
   En dev, `findUnhazed()` lanza con el nombre del que se escapó.
4. **Las estrellas siguen la oscuridad del cielo, no el reloj.** `nightFactor`
   ya vale 1 un cuarto de hora tras la puesta: atarlas a él las pintaba enteras
   sobre la hora azul.
5. **Una familia de estación es UN fichero** (`src/game/stationkit/<familia>.ts`)
   y nada más: `docs/STATIONKIT.md`. La capa común (línea de borde, marcas de
   embarque, vallas de fin de andén, 駅名標 del maquinista) la pone el núcleo.
6. **Lo que se construye antes que el kit tiene que preguntarle por su huella**
   (postes, cables, árboles, casas, atrezzo de landmark): ver §6.
7. **El suelo mineral no lleva el moteado de la hierba.** Sobre gris, las
   manchas de valor se leen como moho (`MINERAL_CALM` en `terrainMaterial.ts`).
8. **Un rótulo de estación no vuela sobre la vía**: `DRIVER_BOARD` entero sobre
   el andén, con test.

## 1. Base: bugs, cascarón, idiomas (trenes 0)

| Sistema | Ficheros | Prueba |
|---|---|---|
| Interpolación de render entre ticks de física (adiós al micro-tirón) | `Game.ts` | `test/renderInterp.test.ts` |
| Horario por vueltas, andenes que se rellenan, bonus y récord | `Schedule.ts`, `Passengers.ts`, `Game.ts` | `test/schedule.test.ts`, `test/platformRestock.test.ts`, `test/passengerFlow.test.ts` |
| Audio: niveles por idioma, freno en una sola voz, pausa real | `AudioEngine.ts` (`setGamePaused`, `setBackgrounded`) | `test/audioEngine.test.ts` |
| Cascarón: splash, pantallas de error, pausa al ocultar, wake lock | `src/boot/*`, `src/storage.ts`, `main.ts` | `test/boot.test.ts`, `test/frameLoop.test.ts`, `test/storage.test.ts` |
| Service worker: 3 s de espera con copia, HTML nunca en runtime | `src/sw-template.js` | `test/serviceWorker.test.ts` + los cinco casos navegados (pasados el 2026-12-01) |
| Build de tienda | `npm run build:store` → `dist-store/` | `test/buildFlavours.test.ts` |
| Tres idiomas con catálogo tipado (en maestro y fallback, ja, es) | `src/i18n/{index,en,ja,es,tester}.ts` | `test/i18n.test.ts`; clave ausente = error de compilación |
| Herramientas de desarrollo y salto de estación en Pausa | `src/tester.ts`, `src/ui/tester.css` | `test/tester.test.ts` y `test/buildFlavours.test.ts` comprueban su exclusión de Pages y tiendas |
| Acerca de + privacidad | `UI.ts`, `public/privacy/index.html` | — |

Idiomas: decisión y fuentes en `docs/tiendas/IDIOMAS.md`. La megafonía
grabada sigue siendo ja + en/es; los rótulos horneados son diegéticos y no se
traducen.

## 2. Instrumentos (dev)

Solo `npm run dev` habilita los controles de prueba. `?tester=0` oculta el panel durante esa visita. La antigua clave `yamanote-tester`, los toques sobre la versión y los enlaces con `?tester=1` ya no activan herramientas en una instalación publicada. En el HUD, los nombres y el diagrama muestran el progreso. En desarrollo se salta de estación desde Pausa.


`src/dev/*`: `await window.__harness`, `__pose({station, distance, camera, hour,
season, weather, hud})`, `__shot()`, `__stats()`, `__measure()`, `__table()`,
`__advance()`, `__frameDiff()`, `__programs()`. Informes en `<html data-*>`:
`frame`, `warmup`, `cab0212`, `art021`, `stationkit`, `vegcorridor`,
`poles-*`, `render-info`, `world-check`. Guía: `docs/rc/INSTRUMENTOS.md`; base
medida en `docs/rc/base-5fd2cbf/`.

Capturas sin interfaz (un Chrome headless por CDP, sin dependencias):
`scripts/capture/shoot.mjs` (una PNG por pose) y `scripts/capture/sheet.mjs`
(hoja de contactos). El panel del navegador integrado está **oculto** para la
página (`document.hidden`), así que el juego se pausa solo: las poses van con
`hud:false`, y para ver el HUD se captura con el headless.

⚠️ En esta máquina `127.0.0.1:5173` puede ser OTRO proyecto de Rubén. El dev de
Japan Loop se abre en `http://localhost:5173`.

## 3. Lectura 1 — ¿Qué veo?

- **Vía** (`trackBed.ts`, `trackArcs.ts`): el balasto estaba triangulado boca
  abajo y no se dibujó nunca. Sección real, grava horneada, nieve propia;
  traviesas en 48 arcos con LOD por tamaño proyectado; multiplicador de mojado.
- **Suelo** (`terrainMaterial.ts`, `terrainArt.ts`): un shader en espacio de
  mundo, tres escalas de un ruido 256². `?terrain=lite` es la variante de una
  lectura (y la de calidad `low`).
- **Tono por distrito** (`zoneAmbience.ts` → `groundTone`, `STATION_GROUND_TONE`):
  dos atributos de vértice (`aTerrOrg`, `aTerrMin`), aditivos, sin línea ni
  junta; orgánico sigue a la estación, mineral no, la nieve lo anula.
  `?groundtone=off`.
- **Estaciones del año sin árboles** (`seasonLook.ts`; ciego-0.2.4: los siete
  jueces cambiaron primavera por verano en Takayama). Primavera: verde fresco
  (`FRESH_GAIN`, luma neutra) y motas de flor (trébol, diente de león, algo de
  rosa) cerca de la vía, sacadas de canales que el shader ya leía — sin
  lectura nueva —, con luminancia RELATIVA al césped del distrito; cielo
  pálido (霞) y menos nubes. Verano: `summerDeep` con tirón 0,85 (color de
  vértice, fuera del hash), más contraste en el moteado, la hierba recupera
  parte del arcén de tierra, cielo más azul y 48 cúmulos más grandes y bajos.
  Otoño e invierno no cambian. Solo suelo orgánico (mineral sin flores ni
  saturación). La cámara de andén (CCTV monocroma) no lleva motas: en gris
  se leían como destellos sobre agua, y el 30 % que dejó la primera versión
  seguía pintando placas claras en Kōyasan y Takayama (revisión). Tinte de cielo SOBRE la mezcla
  de keyframes (nunca en la tabla), ponderado por luz de día. `?seasons=legacy`.
- **Suelo lejano a contraluz rasante** (`terrainMaterial.ts`
  `GRAIN_FOOT_TEXELS`/`MID_FAR_TEXELS`): el grano y las matas se funden donde
  la huella del píxel ya las promedia a lo largo del rayo (estrías hacia el
  punto de fuga: el «agua» de la cámara de andén). Cuatro derivadas, sin
  lectura; anisotropía 16 no cambiaba nada. `?groundfar=legacy`.
- **Fachadas** (`facadeShader.ts`, `facadeLayout.ts`): plantas de 3,4 u y vanos
  enteros desde la matriz de instancia, tres arquetipos, zócalo comercial,
  azotea con nieve; de noche, la regla de encendido de 0.2.3 por ventana.
  Landmarks con fachada propia (Nagoya, Fukuoka, Fushimi, Tokio).
  `?facade=legacy`.
- **Casas** (`houseArt.ts`, `houseWallMaterial.ts`): tesela de un ken por una
  planta; variante quiet (pilares vistos, solo en tier quiet) y mid.
  El pintor antiguo sigue ejecutándose solo para gastar sus dados.
  `?houses=legacy`.
- **Encuadre** (`framing.ts`, `Game.applyProjection`): en pantallas más anchas
  que 16:10 el FOV horizontal se limita y la lente se ajusta al hueco real del
  HUD. 4:3, 16:10 y vertical no cambian. `?frame=legacy`.
- **HUD apaisado** (`style.css` bloque `html.hud-rc`, `ui/hudCruise.ts`): una
  fila de 44 px, objetivos táctiles ≥ 44, atenuación en marcha.
  `?hud=legacy`, `?hudblur=legacy`.
- **Cabina primero, cielo el último** (`OPAQUE_ORDER` en `gfxFlags.ts`).
  `?occluder=legacy`.

## 4. Lectura 3 — ¿Qué hora es?

- **Trayectoria solar** (`sunPath.ts`): culmina a 55° en primavera/otoño, 72°
  en verano, 33° en invierno. El reloj, `nightFactor` y los umbrales del
  crepúsculo no cambian. Una sola direccional (sol → luna pasando por cero),
  hemisferio con color propio, fotograma de hora azul. `?light=legacy`.
- **Sombras** (`shadowRig.ts`): caja ajustada y adelantada, encajada a téxel,
  fundida en sus seis caras. Dieta de proyectores en `SHADOW_DIET` (Scenery).
  `?shadow=legacy|trunks|nofences`, `?shadowStride`.
- **Aire** (`atmosphere.ts`): profundidad de niebla escalada — bruma que
  adelgaza con la altura más una capa de suelo — y tinte hacia un sol bajo solo
  en hora dorada; todo multiplicado por `(1 − túnel)`. `?air=legacy`.
- **Cielo** (`signage.makeCumulusAtlas`, `Scenery` `CUMULUS_*`): cúmulos con
  normal, cima iluminada y vientre en sombra, acotados al tinte; un solo draw.
  `?sky=lite`.
- **Precalentamiento** (`warmup.ts`): enlaza todos los programas bajo las
  cuatro firmas de luz antes del primer frame jugable. `?warmup=off`.
- **Las horas del día** (sesión ciega 1: 2/7 y 0/7 jueces ordenaron la
  serie). Desde media mañana, la TEMPERATURA de la luz y del aire va en un
  solo sentido. **Las 7:30 son la excepción, a propósito**: es el primer
  fotograma del juego y conserva la fila dorada de la candidata, porque las
  tres mañanas frías que se probaron a ciegas dejaron a los jueces sin poder
  decir de qué lado venía el sol (0, 1 y 2 de 7, frente a 7 y 6 con la
  dorada). El precio está medido: una mañana cálida se ordena como tarde y la
  puerta «la hora se lee» no pasa. La bruma (`atmosphere.morningMist`) es del
  alba, de 5:20 a 7:12, y ya se ha ido a las 7:30. → 10:30 limpia y algo fría →
  13:00 sol neutro bajo el azul más hondo, también en el cielo BAJO, que es el
  que se ve desde la cabina (con solo el cénit más hondo, 10:30 y 13:00 seguían
  siendo un fotograma en la revisión) → 16:00 crema cálida → 17:30
  naranja saturado con cénit violeta → hora azul → noche. Tabla `KEYFRAMES`
  de `DayNightCycle.ts` (la de la candidata vive como `RC1_KEYFRAMES`). Las
  luces (ventanas, faroles, brillo del kit, halos) leen `lampFactor`
  (`sunPath.lampFactorAt`): igual que `nightFactor` por la mañana, 0,3 h por
  delante por la tarde — a las 7:30 todo apagado, a las 17:30 las primeras
  encendidas. Al atardecer la hora manda en el aire (`sunsetAir`): el tinte
  diurno del distrito cede un 85 % en niebla y sol, que convertía el naranja
  en velo pastel. `nightFactor` no cambia. `?hours=legacy`.

No se cambió el tone mapper (vetado). No hay DPR adaptativo ni detección de
dispositivo (vetados): la calidad es `high`/`low` a mano (`quality.ts`).

## 5. Lectura 2 — ¿Dónde estoy?

- **StationKit** (`StationKit.ts`, `stationKitRecipe.ts`, `stationKitContract.ts`,
  `stationKitSubstrate.ts`, `src/data/stationArt.ts`, `stationkit/*.ts`): 27
  carcasas y 3 sustratos (Susukino, Nishiki y Nara conservan su cubierta
  autoral). Seis familias, catorce siluetas; ninguna ventana de tres paradas
  consecutivas repite cubierta. Por estación: LOD0 ≤ 2 draws y ≤ 2.800 tri, LOD1
  1 draw ≤ 200 tri, 0 texturas, 0 luces. Los 16 pools legacy de andén ya no se
  construyen; los 8 con cableado vivo siguen. `?stationkit=legacy`,
  `?boarding=off`.
- **Rótulos bajo demanda** (`signResidency.ts`) y distancia de dibujo = niebla
  (`drawDistance.ts`, `?draw=legacy`).
- **Tokio con dos cúpulas**; ladrillo en hiladas.

## 6. Lectura 4 — ¿A qué velocidad voy? y encaje del mundo

- **Corredor** (`Trackside.ts`, `vegContract.ts`): valla por tier, canaleta,
  cuneta y postes hectométricos cada 100 u, en 32 tramos fusionados por
  fracción de vía. ≤ 3 draws y ≤ 3.082 tri en vista. `?corridor=off`.
- **Postes fuera de los andenes** (`poleLayout.ts`): 0 mástiles y 0 postes en la
  huella de ningún andén. `?poles=legacy`.
- **Huella del kit** (`stationShells.ts`, `shellAudit.ts`, `landmarkLayout.ts`,
  `corridorLayout.ts`): cada carcasa se registra una vez y se reduce a 4–16
  cajas; postes, cables, árboles, casas, pilonos y el hueco del corredor le
  preguntan antes de plantarse (los dados se tiran igual). Auditoría de dev en
  `data-shell-clearance`: 0 intrusiones (eran 60). `test/shellClearance.test.ts`.
- **Halos bajo cubierta** (`glowCards.ts`, atributo `aCeil`) y un solo proxy
  de sombra para los seis diseños de neón (`neon-sign-shadow`).

## 7. Presupuesto medido (canónico, 33 poses × mediodía y noche, contra 0.2.3)

Medido el 2026-12-01 en el Mac de desarrollo con `__table()` (headless, 800×370).
Las 66 filas están en `docs/rc/rc-0.2.4/cost-table.json`, junto a la base de
`docs/rc/base-5fd2cbf/`.

| Puerta del acta §2.4 | Resultado |
|---|---|
| Draws a mediodía ≤ 0,90× por pose | ×0,63…×0,87 (media ×0,75); máximo absoluto 178 |
| Triángulos ≤ 0,75× y ≤ 520k (noche ≤ 0,85×) | mediodía ×0,51…×0,55, máximo 395.582; noche ≤ ×0,65 |
| Draws de noche: diferencia ≤ 0 | ×0,73…×0,99 en las 33 poses (la peor, 146 → 144) |
| Pase de sombra ≤ 20 draws y ≤ 70k tri | 11…18 draws a mediodía (19 como máximo en las 66 poses) y 49,2k…64,6k tri; eran hasta 47 draws y ≈ 185k tri |
| Texturas en GPU ≤ base − 30 MiB | 109,6 → 30,0 MiB |
| Programas ≤ base + 6 (mismo barrido, sin precalentar) | 107 → 104 |
| Kit por estación | ≤ 2 draws, ≤ 2.800 tri propios + ≤ 300 de capa común; 0 infracciones en las 30 |
| ms de GPU en escritorio, cabina (800×370, DPR 2, intercalado ×3) | mediodía **×1,17 (no pasa ≤ 1,00×)**; noche ×0,78 (pasa ≤ 1,10×) |
| Fases nuevas por frame ≤ 0,1 ms | `f:drawdist` 0,006 · `f:track` 0,005 · `f:stationkit` 0,001 ms |

El sobrecoste de la cabina a mediodía no tiene un responsable único (ni un
fusible lo devuelve solo): es la suma de las carcasas de estación, las casas y
el lecho de vía, que en 0.2.3 no se dibujaba. `docs/rc/rc-0.2.4/` guarda las 66
filas, las tres pasadas de cada lado y el log de la «Prueba de mediodía»
corrida entera en un Chrome headless de escritorio (454,6 s, p95 9,8 ms,
programas 155 → 155, 2 frames > 33 ms en el teletransporte inicial).

Con precalentamiento los programas son unos 140-155 al cargar: es su trabajo. El
tiempo de GPU del escritorio no es el del teléfono: **el veredicto lo dan las dos
sondas físicas** (nocturna «🌿 Prueba gráfica» y «☀️ Prueba de mediodía», en
Pausa → Rendimiento en desarrollo).

## 8. Hash del mundo

El semántico y el estructural cambian respecto a 0.2.3 SOLO en los grupos que
declara el comentario de `src/game/worldReferences.ts`, que se re-capturó al
cierre con dos cargas limpias de `?canon&checkWorld`.

## 9. Fusibles

| URL | Devuelve | Campo |
|---|---|---|
| `?frame=legacy` | lente fija de 68° | `frame` |
| `?light=legacy` | la luz de 0.2.3 | `lightLegacy` |
| `?shadow=legacy` / `trunks` / `nofences`, `?shadowStride=N` | sombras de 0.2.3 / troncos / sin vallas / cadencia | `shadow*` |
| `?air=legacy` | niebla plana (la corrección de espacio de color se queda) | `air` |
| `?hours=legacy` | el día de la candidata 0.2.4 (tabla, sin bruma matinal, luces simétricas) | `hours` |
| `?sky=lite` | nubes planas | `skyLite` |
| `?terrain=lite` | suelo de una lectura | `terrainLite` |
| `?groundtone=off` | sin tono por distrito | `groundTone` |
| `?seasons=legacy` | estaciones de la RC 0.2.4 (sin motas, verano de 0,6, cielo y nubes iguales todo el año) | `seasons` |
| `?groundfar=legacy` | grano y matas sin fundido rasante | `groundFar` |
| `?facade=legacy` | fachadas de 0.2.3 | `facadeLegacy` |
| `?houses=legacy` | casas de 0.2.3 | `houseArt` |
| `?stationkit=legacy` | andenes de 0.2.3 | `stationKit` |
| `?boarding=off` | sin marcas de embarque | `boardingMarks` |
| `?soffit=legacy` | marquesinas sin el rebote del andén (`uKitBounce`, ArtKit) | `soffitBounce` |
| `?kitread=legacy` | urban/youth sin la lectura desde abajo (cajas de rótulo en la cumbrera del plegado, forro oscuro del diente de sierra, brazos oscuros de la hoja) y Dōtonbori con la testera ciega | `kitReading` |
| `?scrub=legacy` | matorral también sobre suelo mineral | `scrubOnMineral` |
| `?cabnext=off` | LED de cabina sin 次は / NEXT | `cabNextLabel` |
| `?bridgecable=legacy` | cables del Rainbow Bridge blancos a toda hora | `bridgeCableLegacy` |
| `?cctv=legacy` | filtro de la cámara de andén de la RC (contraste 1,18) | `cctvLegacy` |
| `?corridor=off` | sin corredor | `corridor` |
| `?poles=legacy` | postes de 0.2.3 | `poleClearance` |
| `?draw=legacy` | sin recorte por niebla | `drawDistance` |
| `?occluder=legacy` | orden de dibujo de 0.2.3 | `occluder` |
| `?warmup=off` | sin precalentar shaders | `warmup` |
| `?hud=legacy`, `?hudblur=legacy` | HUD apaisado de 0.2.3 / con desenfoque | `hudLandscape`, `hudBlurLegacy` |
| `?quality=low|high` | nivel de calidad (no se guarda) | `quality.ts` |
| `?fabric=off` | sin tejido urbano (D2-2; ni se construye ni tira dados) | `fabric` |
| `?towergrid=legacy` | torres con el giro libre de la candidata (con el tejido encendido también lo baraja: para el A/B del giro, `fabric=off` en las dos ramas) | `towerGrid` |
| `?kanban=off` | fachadas sin rótulos de comercio (D2-1; uniform, mismo programa) | `kanban` |
| `?facadefill=on` | **opt-in**: relleno de la cara en sombra (D2-1). Apagado por defecto: no pasó sus puertas | `facadeFill` |
| `?neonatlas=off` | el neón de estación en sus seis pools de la candidata (D2-3) | `neonAtlas` |
| `?groves=off` | sin bosquetes en los tramos quiet/green (D2-3) | `groves` |
| `?ridge=legacy` | los picos sueltos de la candidata, sin cordillera continua (D2-3) | `ridge` |
| `?crowns=legacy` | copas como las construía la candidata (D2-3) | `crowns` |
| `?terminalfix=legacy` | familia terminal con el banco marrón y los faldones cortos (D2-4) | `terminalFix` |
| `?nightground=legacy` | suelo nocturno de business/downtown como en la candidata (D2-4) | `nightGround` |
| `?greentone=legacy` | verde lima de Nara y Nishiki en primavera y verano (D2-4) | `greenTone` |
| `?trainroof=off` | el tren de la candidata: techo del color de la caja, sin aire ni pantógrafo (D3-3) | `trainRoof` |
| `?cabbake=on` / `legacy` | cabina horneada por posición (D3-1) / sombreada como en la candidata. **Por defecto legacy**: su A/B a ciegas no pasó | `cabBake` |
| `?cabceil=legacy` / `on` | tercio superior de la cabina sin / con su fabricación (D3-1). Por defecto encendido, por enmienda de los siete | `cabCeil` |
| `?cabsky=on` | **opt-in**: tinte de hora en el forro de la cabina (D3-2). Apagado por defecto: dos condiciones firmadas son incompatibles | `cabSky` |
| `?cabview=classic` / `wide` | vista de cabina por URL (D4-1): gana a la opción de Pausa y no se guarda. Sin él manda la preferencia del jugador y, si no hay, la clásica. No es peldaño: el defecto lo decide Rubén | `cabView` |
| `?fabrictall=off` | el tejido bajo de la segunda reunión, sin torres ni pared, y apagado de noche (D4-2) | `fabricTall` |
| `?facadefam=off` | torres con un solo muro por distrito y rótulos igualados a su fachada (D4-3) | `facadeFamilies` |
| `?nearrow=off` | sin la franja junto a la valla (D4-4) | `nearRow` |
| `?nearrownight=off` (hasta `ed1fc43` se llamaba `?rownight`) | las piezas fundidas de la franja (cobertizos, muros, tejadillos, 蔵) conservan de noche su albedo de día. Encendido, bajan con los farolillos como las fachadas (ronda 2 de aceptación) | `nearRowNight` |
| `?parcels=off` | suelo sin parcelas ni arrozales (D4-5) | `parcels` |
| `?facstatic=legacy` | el vértice de fachada vuelve a recorrer 64 puntos de vía, 30 paradas y 24 carteles por vértice (D5-2, optimización; la imagen no cambia) | `facadeStatic` |
| `?facdepth=off` | sin balcones en la fila 1 del tejido ni borde terminado en Susukino (D5-2, lo CONSTRUIDO) | `facadeDepth` |
| `?facreveal=on` (pide `facdepth` y `facstatic`) | **opt-in, compilado fuera por defecto**: hueco de ventana con carpintería, alféizar, escaparate de planta baja y toldos PINTADOS en el fragmento de fachada (D5-2). Cuesta +6,2 % de GPU en paradas de ciudad | `facadeReveal` |
| `?kanbantext=off` | rótulos de comercio como paneles lisos, sin letra (D5-2; también la ruta automática sin fuente CJK) | `kanbanText` |
| `?parcelfast=legacy` | la tabla de ocupación de las parcelas, de vuelta en el texto del sombreador (D5-3, optimización; la imagen y la huella del mundo no cambian) | `parcelFast` |
| `?lots=on` | **opt-in**: solares con uso, ningún 畑 junto a una parada de ciudad, surcos variados, arrozal con 畦 (D5-3). Apagado: no pasó su puerta de mirada y cuesta ≈ +5 % | `lots5` |
| `?sode=off` | sin 袖看板, sus halos ni sus charcos de luz (D5-4) | `sodeKanban` |
| `?street=off` | sin peatones ni bicis en las aceras y sin rumor de calle (D5-4) | `streetLife` |
| `?npc3d=on` | **opt-in**: las figuras 3D de prueba de 0.2.1 en Susukino y Nishiki (§23). Apagado por defecto por decisión de Rubén: ni se construyen ni se dibujan | `npc3d` |
| `?npclife=off` | personajes como en lo publicado: colas que solo se balancean, calle con densidad por urbanidad y sin camino en las zonas tranquilas (§23) | `npcLife` |
| `?kids=off` | sin colegiales, ni en la calle ni en el andén; la hoja de sprites vuelve a sus nueve filas (§23) | `schoolKids` |
| `?walkaround=on` | **opt-in**: quien baja del tren y las filas que suben rodean las columnas, bancos y pabellones del andén en vez de atravesarlos (`walkAround.ts`, §23). Apagado por defecto: nadie lo ha juzgado a ojo en el build integrado; apagado es el paseo publicado, byte a byte | `walkAround` |
| `?rowlife=on` (pide la franja) | **opt-in**: casas de la franja vestidas — tres familias de tejado, canalón, 室外機, ropa tendida, 下屋 (D5-1 v2). Apagado: neutro de día en la mirada a ciegas y ≈ +3 % de GPU | `rowLife` |
| `?rownight=on` (pide `rowlife`) | **opt-in**: de noche las paredes de las casas vestidas caen y sus ventanas se encienden (D5-1) | `rowNightLit` |
| `?rowcars=on` (pide la franja y las parcelas) | **opt-in**: coches aparcados en los solares de asfalto junto a la vía (D5-1) | `rowCars` |
| `?jingles=legacy` | las melodías de andén publicadas, sorteadas y con sus once estaciones mudas, en lugar de los treinta jingles compuestos (no es gráfico; detalle en `docs/JINGLES.md`) | `jingles` |

Escalera de fusibles ante una sonda física que no pase (acta C2): se apagan de
uno en uno, repitiendo la sonda — `?sky=lite` → `?terrain=lite` y
`?groundtone=off` → `?air=legacy` (la corrección de espacio de color se queda) →
un tope de DPR fijo más bajo, nunca adaptativo (`?dpr=1.5`, que es bandera de
medida disponibles en desarrollo) → y solo al final `?frame=legacy`, con lo que cae
la puerta de encuadre y se declara ×3.

Dos cosas que NO son peldaños: la cadencia de sombras (`?shadowStride`), que
existe para medir y está vetada como remedio; y `?quality=low`, que es el freno
de mano manual del jugador y apaga varias cosas a la vez (DPR 1,5, sin MSAA, sin
pase de sombra y las variantes lite), así que no atribuye nada.

**Desde la segunda reunión de diseño (D2-2, Sam 3):** el PRIMER peldaño de esa
escalera es `?fabric=off`, por delante de `?sky=lite`: es geometría nueva que
ningún teléfono ha medido todavía.

**Desde la tercera (D3-1, Sam 6):** el segundo peldaño es `?cabceil=legacy` (y,
con él, `?cabbake=legacy`: la cabina de la candidata en un enlace,
`?cabbake=legacy&cabceil=legacy`), también por delante de `?sky=lite`. El
horneado corre una sola vez, al construir la cabina; no es coste por frame,
pero ningún teléfono ha medido lo que tarda.

**Desde la cuarta (D4):** si suspende la sonda NOCTURNA, el primer peldaño es
`?fabrictall=off` (devuelve el tejido bajo y su noche apagada) y, si no basta,
`?facadefam=off`; si suspende la de MEDIODÍA, `?parcels=off` (el sombreador del
terreno es lo que más fragmentos gana) y después `?nearrow=off`. Los cuatro van
por delante de `?fabric=off`, que quita además el tejido de D2. `?cabview` no es
un peldaño: es la decisión de Rubén. En la vista amplia, antes que cualquier
fusible, se vuelve a la clásica. `?nearrownight` tampoco es peldaño (una escritura
de color cuando cambia la lámpara).

**Desde la quinta (D5):** lo que se publica encendido no cuesta más GPU de
escritorio que `ed1fc43` (§22), así que sus fusibles van DETRÁS de los de la
cuarta: de noche `?sode=off` (halos y charcos son sobredibujo aditivo) y luego
`?street=off`; de día `?street=off` y luego `?facdepth=off`. `?kanbantext=off`
NO es peldaño (es un uniform: el programa conserva el código, como
`?kanban=off`). Las dos optimizaciones tampoco. Y una advertencia que vale para
todo fusible futuro: **un `if` sobre un uniform no apaga el coste** — la GPU
aplana la rama y ejecuta los dos lados (§22). Lo que tenga que salir del
frame sale del programa (un `#define`) o de la escena.

**El suelo de coste de esa escalera no es lo publicado.** Con los diez
fusibles de la quinta tanda apagados, la noche en ciudad cuesta +3,0 % sobre
`ed1fc43` (5 de 6 parejas): `?kanbantext=off` deja su código en el programa y
`?facstatic=legacy` devuelve los bucles del vértice. Con los valores por
defecto cuesta −1,0 %. Es decir: NO apagues `facstatic` ni `parcelfast` para
ahorrar — son las que ahorran (3–4 puntos de noche en ciudad).

**Lo que el PerfLog del teléfono decide por sí solo** (ronda 2 de aceptación,
Sam y Marco): la cabecera `buildMs` trae ahora `nearRow` y `parcels`. Si la
franja tarda más de 150 ms en el teléfono, `?nearrow=off` sube a primer
peldaño; si el recorrido de ocupación de las parcelas añade más de 1 s al
arranque, `?parcels=off`.

**`?kanban=off` NO es un peldaño de rendimiento.** Pone a cero un uniform: el
programa de fachada conserva todo el código del rótulo, así que no ahorra
fragmentos ni sirve como A/B de GPU. Es un interruptor de imagen. Tampoco lo es
`?streets`: D2-5 no entró (abajo) y no hay código que lo lea.

**D2-5, las calles como geometría, no entró.** Se construyó entero (rama
`rc/d2-5-calles`: 15 calles tras las reglas de «ninguna raya sobre hierba
vacía», ≤ +1 draw, 2.936 triángulos en el anillo, 0 programas) y sus dos
revisores dijeron «no entra», con su ingeniero de acuerdo. Desde la cabina una
calle transversal es una astilla de uno o dos píxeles: cambiaba entre el 0 % y
el 0,06 % del fotograma en las poses de cabina, 0 px en el CCTV de Tokio, en
Fukuoka y en Kamakura, y ninguna pose a la primera mirada. La prueba de acabado
de Yui no pasaba (saltos de 26–99 px al entrar una calle por el corte en
`quality=low`), y dos de sus condiciones no se podían cumplir sin el sombreador
del terreno, entonces vetado. El acta de la ronda 2 preveía exactamente esto:
cae sin bloquear la tanda. El fusible `streets` queda reservado y apagado. La
cuarta reunión atacó el mismo suelo por otro lado: parcelas en el sombreador
(D4-5) y lo vertical junto a la valla (D4-4).

**Sonido y cámara de andén.** Con el tren en el túnel y la cámara de andén
activa, la imagen muestra lluvia y andén mojado (siguen al ojo, `viewTunnelF`)
y el audio suena a túnel: el sonido es el del tren, no el de la cámara. Es una
decisión, no un descuido.

## 10. D2-2 · Tejido urbano y retícula de torres (segunda reunión de diseño)

Acta: `docs/panel-equipo/acta-diseno-0.2.4-ronda2.md`, paquete D2-2. Código:
`cityFabricLayout.ts` (plan puro, corre en node), `cityFabric.ts` (mallas),
`fabricContract.ts` (presupuesto) y `test/cityFabric.test.ts`.

**Retícula de torres** (`?towergrid=legacy` la devuelve). El giro de cada torre
sale del MISMO dado de `rngCity` que antes (`towerYaw`), así que el flujo no se
desplaza: `semanticDiff` contra legacy = solo los seis `city-buildings-*`;
sombra idéntica en las 66 poses. **Ojo con el A/B:** con el tejido encendido,
`?towergrid=legacy` baraja también el tejido (las torres giradas rechazan otros
lotes, y el flujo `city-fabric` se consume lote a lote, así que todo lo que
viene detrás cambia). Para comparar solo el giro: `?fabric=off` en las dos
ramas.

**Tejido** (`?fabric=off` no lo construye ni tira un dado). Lotes en el marco
de la vía, frente alineado con la tangente (±0,05 rad), fila 1 de 15 a 45 u y
fila 2 de 55 a 110 u, calles de 6–10 u cada 2–5 lotes que terminan en la valla
(ninguna enfrente de otra al otro lado), plantas en múltiplos de `FLOOR_H`
(urban 3–8, mid 2–4; Kioto bajo 2–4 en fila 1, comprobado en el centro y el
extremo de cada lote), base hundida 0,5 u bajo el suelo más bajo de la huella.
Exclusiones: tramos quiet, art021/art023 enteras y el borde de autor de
Yokohama, lado mar (bay y costa), carcasas, andenes, ventana del neón
(−60…+130 × 10–40; ahí la fila 1 se retranquea a 41–54), trinchera y su
aproximación, paso a nivel, carretera, torres (su huella girada real), props
de landmark, las filas de casas de Scenery por la COTA de su fórmula (ver la
desviación) y la franja de la línea eléctrica desplazada (abajo). Visuales
libres (test): andén y 駅名標 desde 300 u, paso a nivel desde 260, portal desde
150, carteles 500/250/100 y postes de hectómetro desde 300, en curva a ambos
lados.

**Lo que se planta DESPUÉS del tejido pregunta por su huella** (regla 7,
revisión de D2-2). Scenery se construye detrás de City:
- Pinos y matorral: `fabricBlocks(x, z, r)` (`cityFabricTypes.ts`, la misma
  lista publicada que lee D2-5) los descarta después de tirar todos sus dados,
  como ya hacía con las carcasas; el flujo de vegetación no se mueve. Medido:
  13 pinos menos (12 atravesaban un tejado o una pared), así que la sombra
  pierde 182 triángulos (13 × 14) en las 66 poses: menos, nunca más. Con
  `?fabric=off` la lista está vacía y el mundo es el de la RC.
- La línea eléctrica: donde `poleLayout` la desplaza detrás de un andén de
  puerta izquierda (o de una carcasa), el plan deja una franja libre del poste
  anterior al siguiente, hasta 8 pasos de esquiva (32,8 u), y el recorrido
  entero (44,8 u) alrededor del pie que comparte tramo con una casa, cayendo en
  línea recta por sus dos hilos. La fila 1 se retranquea detrás de la franja,
  como detrás del neón. La ocupación de Scenery cuenta `city-fabric-` como
  edificio, así que un poste nunca elige un hueco dentro de un bloque. Medido y
  probado en node: la línea queda donde estaba sin tejido (mismos offsets, 0
  bloqueados), con 0 pies, 0 crucetas y 0 hilos dentro de un lote.
- Auditoría en el navegador (todas las instancias de la escena contra los
  lotes, con su radio): 0 pinos, 0 matorral, 0 postes, 0 crucetas, 0 hilos.

**Vista exterior.** La cámara orbital gira a 36 u del tren, apuntando 2,8 u
sobre el carril. Un bloque de la fila 1 que se interponía llenaba el cuadro de
tejado (Sendai, Enoshima, Kobe: el 6 % del anillo). Ahora la fila 1 queda bajo
la recta ojo → tren de los dos flancos de salida (±(π − 0,55)) con el pitch de
salida (0,42) y por encima: un bloque más alto se retira de la valla
(`orbitFront`: 3 plantas desde ~17 u, 4 desde ~23, 5–6 desde ~29), como las
fachadas de una calle japonesa, y cada lote se comprueba en 3D contra la
cámara real (`orbitBlocks`). Test en node: el anillo cada 3 u × 2 flancos × 2
pitch, 0 vistas tapadas. Medido en el navegador (4.000 posiciones): flancos de
salida 0 % (antes 6,2 % / 6,1 %); de lado puro 1,9 % / 1,6 %; **con el pitch
mínimo (0,18) el ojo baja a la altura de la calle y un bloque se interpone en
el 12,3 % / 6,5 % del anillo** (antes 11,9 % / 9,8 %): eso no se garantiza, igual que en una calle
real; el arreglo de fondo sería que la cámara exterior colisione con el tejido
(Game.ts, fuera de este paquete).

**Dos pools, no uno por zona.** La cámara tiene el plano lejano a 9.000 u (el
anillo entero), así que la esfera envolvente de una zona solo recorta por
dirección de vista. Medido con `__table()`: un pool por zona ponía hasta 13
zonas dentro del frustum a la vez (+13 draws en la cámara de andén de Nagoya).
Se fusionaron, como ordena el acta antes de tocar el tope, en dos: cálido
(Fukuoka→Dōtonbori, material `youth`) y frío (Sendai y Otaru→Yokohama, material
`business`). Sendai pasó al frío en la revisión: sus bloques llevan la fachada
de sus torres; Fukuoka y Nagoya (downtown) llevan la `youth`, que es el coste
de la fusión (un tercer pool es un draw más en todas las poses). Mismo objeto
material que las torres: programas idénticos (143 = 143 en la tabla). La
condición c de Marco («la esfera de cada pool deja fuera las zonas vecinas»)
**no se cumple por diseño**: cada pool se dibuja entero en las poses que lo
ven. Coste: ≤ 6.380 triángulos (todo el tejido), +1/+2 draws. Pendiente de la
aceptación explícita de Marco y Sam y de la medida de vértices en el iPhone.

**Tabla de coste (`__table()`, 66 poses, revisión).** Draws: +2 en 38 poses,
+1 en 28, nunca más (tope: +3 mediodía, +2 noche). Triángulos en vista: +5.938
como máximo (tope 40.000). Programas, texturas y `shadowDraws` idénticos a la
RC; `shadowTriangles` −182 en las 66 (los pinos que ya no atraviesan bloques).
**fukuoka-platform-2200 da +2, y el tope es +1 hasta que entre el −5 de D2-3**:
el paquete no se integra antes (Marco a, Sam 2). Con los fusibles apagados la
tabla es la de la RC fila a fila.

**Noche.** Cada lote lleva su energía nocturna en el color de instancia (rojo −
azul; 0 en todas las torres, que son grises) y una línea de `facadeShader.ts`
la aplica a ventanas y bajos. En la revisión, medido POR URL (no ocultando
pools en el mismo frame, que daba otra cifra): la calle de los distritos
youth (zona youth y la vía entrando en una estación youth) a 0,9 y el resto a
0,22 (`FABRIC_NIGHT_ENERGY`). Contra `?fabric=off&towergrid=legacy`:
dotonbori-cab-night 57,35 → 62,33 (+8,7 %; la retícula sola lo bajaba −2,7 %);
nagoya-cab-night 66,68 → 66,48 (−0,3 %).

**Desviación declarada (pendiente de firma).** El acta pedía "en mid, nada por
debajo de 60 u". Con una máscara de píxeles de suelo, la franja 7–60 u es el
92 % del suelo entre la valla y las torres: con esa regla la puerta de Aiko no
podía moverse. Se sustituyó por la cota de la fórmula de las casas (cada una de
las 470 ranuras, ± 13 u a lo largo y 4–46 u de lado), fijada al código de
Scenery por el test.

**La puerta de Aiko no se cumple, y la geometría del acta dice por qué.** La
máscara mide el suelo de 7 a 110 u; el acta empieza la fila 1 en 14 u. En
tokyo-cab-day-4x3 la franja 7–15 u es el 51 % de ese suelo (10.394 de 20.212
píxeles) y en fukuoka-cab-day-4x3 el 64 %: aunque el tejido tapara TODO el
suelo de 15 a 110 u, la puerta no llegaría al −50 %. Medido en la revisión:
Tokio cabina −9,4 % (−19,4 % en la parte alcanzable, 15–110 u), CCTV de Tokio
−11,7 %, Fukuoka 0 % (la llegada a Fukuoka es tramo quiet con casas: el acta
prohíbe ahí el tejido). En las estaciones manda además la ventana del neón
(190 × 30 u a los dos lados para dos o tres carteles en una estación mid).
Propuestas para el panel: la huella real del neón (cuando D2-3 lo haga una
malla con disposición pura), que la llegada a una estación urban tome su tier,
o mover el umbral a la franja que el acta deja construir.

**Planos de valor (Yui b).** El sombreado por fila (1,08 / 0,92) queda atrapado
por el clamp de ±8 % de la fachada y la niebla aclara lo que oscurece: la fila
2 se leía a 1,3/255 de la fila 1 en Tokio. `FABRIC_ROW_PLANE` (fila 2 × 0,66)
viaja en el verde del color de instancia y una línea de `facadeShader.ts` lo
aplica solo al tejido (rojo > azul: las torres son grises y el skyline,
azulado). Medido: fila 1 / fila 2 / torres en tokyo-cab-day-4x3 91,4 / 81,3 /
103,6 y en fukuoka-cab-day-4x3 132,7 / 99,7 / 114,8 (≥ 8/255 entre planos).

**Deuda con dueño: la cámara orbital.** En los flancos de salida no queda
ningún bloque alto delante del tren (0 %), pero con el pitch mínimo el 12,3 % /
6,5 % del anillo tiene un bloque entre la cámara y el tren, y en
enoshima-exterior-day un bloque de la fila 1 entra en primer plano y ocupa en
torno a un cuarto del cuadro (peor que la candidata, donde era pradera). En la
llegada a Kamakura un lote de la fila 2 tapa las patas del hito rojo. El arreglo
de fondo es colisión de cámara en `Game.ts`; enoshima-exterior-day queda como
pose de regresión. Lo anotó el panel de aceptación (punto 4) y viaja a la
siguiente tanda del tejido.

**Nota de versión (Diego):** la calle llena sigue muda. El sonido por zonas no
sabe del tejido; es deuda de audio declarada, no un olvido.

**Fusible por defecto (Lena c).** `fabric` nace encendido en `GFX_DEFAULTS`
(commit 0, fuera de este paquete). La condición de Lena es que no salga así a
`main` hasta que las dos sondas del iPhone hayan corrido; lo decide el
integrador.


## 11. D2-1 · Rótulos de comercio en la fachada (segunda reunión de diseño)

Código: `facadeLayout.ts` (reglas puras y paleta), `facadeShader.ts` (la capa),
`test/facadeKanban.test.ts`. Fusibles: `?kanban=off`, `?facadefill=on`.

- **Es una capa del MISMO programa de fachada**, encendida por uniform
  (`uFacKanbanOn`): 0 draws, 0 texturas, 0 programas, hash del mundo intacto.
  Medido: las 66 poses de `__table()` idénticas a la candidata.
- **Quién lleva qué**: youth, columna tategaki en una arista de cada edificio y
  banda de paneles sobre los bajos (una de cada dos fachadas, 1–2 filas);
  downtown (Nagoya, Susukino, Fukuoka), solo columnas y en paleta fría —
  Nagoya tiene que seguir fría al lado de Dōtonbori—; business, casi nada. Los
  landmarks horneados (cristalera de Nagoya, piel de Fukuoka, ladrillo de Tokio,
  tiendas del torii) no llevan rótulo, a propósito. «urban» es un tier, no un
  distrito: no existe como arquetipo de rótulo.
- **De día el rótulo iguala el VALOR de la fachada que tapa** y se distingue
  por color (regla de Yui y puerta `__frameDiff`): refleja el cielo en la
  proporción de vidrio que tenía esa fachada. Un panel mate en sombra perdía
  ese reflejo y abría un agujero oscuro (Nagoya, la esquina cercana).
- **De noche** la energía lejana del rótulo es la de las ventanas plegadas
  (`KANBAN_NIGHT_TRIM.far = BAND_TRIM`, con test de la desigualdad) y la energía
  por lote del tejido (`fNight`, §10) también atenúa sus rótulos.
- **El glifo** es un rectángulo macizo o dos barras (condición de Haruto):
  renglones de 2 a 6 caracteres centrados en el panel, nunca un carácter
  suelto. Nada parpadea: no hay reloj en la fachada.
- **La regla de columna se escribe UNA vez**: `kanbanColumnGlsl()` emite el
  GLSL y el test evalúa ese mismo texto contra `kanbanColumn()` en TypeScript
  para todas las alturas, anchos y plantas. Así apareció un desacuerdo de
  redondeo en float32 (`KANBAN_CHAR_EPS`).
- **`facadefill` es de opt-in.** El relleno de la cara en sombra subía
  `__frameDiff` a 80 km/h sobre la candidata (Nagoya +2,8 %, Tokio +1,3 %), la
  GPU de Nagoya +6,7 % y aplanaba el fotograma de arranque (sol/sombra 1,65 →
  1,58). Regla del acta: vuelve a legacy. El fusible se llama igual pero su
  posición por defecto es apagado; el shader no lee la URL por su cuenta.
- Medido: `__frameDiff` Nagoya 7,064 (RC 7,096), Dōtonbori 4,440 (4,468); GPU de
  cabina a mediodía +0,5 % de media; luma nocturna Dōtonbori −0,6 %, Nagoya
  −0,05 %.
- **Lo que no hace**: fuera de Dōtonbori de noche, en las trece poses de la
  prueba a ciegas rinde ≈ ×1,0. Su sitio son las estaciones youth y el tejido.

## 12. D2-3 · Neón fusionado, cordillera y bosquetes (segunda reunión de diseño)

Código: `neonAtlas.ts`, `ridgeLayout.ts`, `groveLayout.ts`, `groveContract.ts`,
`Scenery.ts`, `SakuraCanopy.ts` y sus tres tests. Fusibles: `?neonatlas=off`,
`?ridge=legacy`, `?groves=off`, `?crowns=legacy`.

- **El neón paga la noche.** Los seis pools de carteles son una sola malla
  fusionada sobre un atlas de seis celdas: −5 draws en 51 de las 66 poses y −4
  en las quince quiet (donde un bosquete devuelve uno). `placeNeonSigns` tira
  los dados de `rngSignage` exactamente como antes; `neon-sign-shadow` y
  `neon-sign-poles` no cambian. Texturas +0,42 MiB (el atlas).
- **Cordillera**: tres capas en el MISMO pool `horizon-peaks` (1 draw, +2.616
  tri). Ya no se ilumina ni recibe niebla: cada cresta toma una fracción, según
  su capa, del cielo más oscuro que puede tener encima (`skyFloor`, que repite
  el shader de la cúpula con su banda y el lóbulo del sol), y el pie se funde
  con la banda de bruma. La primera versión era más clara que su cielo al
  crepúsculo desde Kiyomizu (142 frente a 138); el test la compara ahora contra
  400 cielos en las cuatro estaciones. Toda esquina de lomo queda detrás del
  cinturón de torres (`SKYLINE_REACH`, 1404 u). Fuji sigue singular.
- **Cordillera dentro del aire (panel de aceptación, tanda 2).** El suelo
  del cielo por canal hasta 0,18 de elevación era un oliva que ningún cielo
  tenía (al crepúsculo de Kiyomizu, 133/97/51 bajo una banda 230/124/68) y la
  capa cercana quedaba a 0,56 del cielo a mediodía. Ahora cada lomo se pinta
  contra el cielo más oscuro hasta la cresta más alta que tiene **vista desde
  el ojo actual** (vértices de cresta, +0,004 de margen), elevada a la de
  cualquier lomo de una capa más lejana en el mismo sector de rumbo (24
  sectores, ±1): así una capa lejana nunca sale más oscura que la de delante.
  El color de la instancia va `air` hacia el blanco antes de multiplicar
  (`RIDGE_LAYERS.air`: día / hora dorada y azul / noche, por el `sunDir` de
  la cúpula); la noche vuelve exactamente a la candidata (aire 0 y suelo hasta
  0,18). Ganancia 0,97 con el color recortado a 1. Medido (luma de cresta /
  cielo justo encima): tokyo-cab-day-4x3 0,80 / 0,89 / 0,96, fukuoka-cab-day-4x3
  0,79 / 0,87 / 0,95 (antes 0,56–0,72); kiyomizu-exterior-dusk capa cercana
  129,5 frente a la torre velada 135,7 (antes 91), matiz 22° frente a 21° de
  la banda; ningún píxel de cresta por encima de su cielo; la noche de
  Takayama idéntica. `?ridge=legacy` no cambia (PNG idénticos byte a byte).
- **El repintado no trabaja por frame (Marco).** `Scenery.paintRidge` pasa
  los uniforms tal cual a `RidgePainter.update` (`ridgeLayout.ts`, carga en
  node). Tres puertas antes de tocar nada: el ojo a menos de 2 u de donde se
  midieron las crestas, y los floats crudos de la cúpula, la banda y el sol
  dentro de `RIDGE_RAW_EPS` (sumados, menos de ¼ de escalón de 8 bits en
  pantalla) → sale sin evaluar la cúpula; si no, una pasada de 37 × 2
  muestras y solo repinta si el suelo, la banda o el aire se movieron ¼ de
  escalón desde el último repintado, si cambió la cima de algún lomo o si el
  repintado estacional subió la versión. Nada asigna en esos caminos (búferes
  tipados del propio pintor; el test fija además el cuerpo de `paintRidge`).
  `test/ridgeLayout.test.ts`: mil frames iguales = cero pasadas y cero
  repintados; bajo el umbral, cero.
- **Bosquetes**: solo en tiers quiet y green; 261 copas en cuatro tramos
  (Takayama, Uji, Shirakawa-gō, Arashiyama), 17.226 triángulos en todo el
  anillo. Nacen del suelo (base hundida: `floating = 0`), ninguna mide menos de
  3 px a su distancia máxima ni en ancho ni en alto, y ninguna está donde la
  mire una pose urban o bay (`poseViews`/`inPoseView`: las tres cámaras de cada
  estación a 300 y 0 u, con el peor caso de alcance, el de `air=legacy`).
  `beforeRender` repite la prueba cada fotograma y contra el frustum. El
  builder cuenta oclusiones de líneas de visión (carteles, paso a nivel, barrido
  de ±8 u) y `enforceGroveBudget` exige cero: es el contrato con el que se
  levantó el veto VEG-2.
- **Copas**: el cono del pino se asienta en su tronco y la copa del cerezo se
  cierra por debajo. No se añade ni se retira ningún árbol (el acta no lo
  autoriza): el pino junto al andén de Fukuoka sigue ahí.
- **Lo que no hace**: en las trece poses de la prueba a ciegas rinde ≈ ×1,0; se
  ve en Nara y Takayama. Su valor es el −5.
- Avisos: desde cámaras altas la llanura velada tapa el pie de algunos lomos;
  en invierno el repintado `broadleaf` deja las copas en un gris pardo claro;
  bajo `?air=legacy` pueden verse copas veladas a más de 1080 u en el centro de
  nara-cab-day.

## 13. D2-4 · Acabado: andén de Tokio, noche de Nagoya, verde de Nara

Código: `stationkit/terminal.ts`, `zoneAmbience.ts` (`nightGroundTint`, puro y
con test), `Game.ts`, `test/finishD24.test.ts`. Fusibles: `?terminalfix=legacy`,
`?nightground=legacy`, `?greentone=legacy`. Coste: 0 en todo, en las 66 poses.

- **La «cuña naranja»** de la cámara de andén de Tokio era el banco de viajeros
  (asiento marrón cálido sobre patas que se perdían en la sombra de la losa).
  Se repinta en acero (0x5a6670) y no se mueve. **La «doble cubierta»** eran los
  dos faldones del lucernario de `trussCanopy` (Tokio y Otaru), que se quedaban
  a 1,7 u de la cumbrera; ahora llegan, con las mismas cajas.
- **Las «barras blancas» del parabrisas** son las bases planas de los cúmulos
  cortadas por la visera. Dueño: el cielo (`Scenery.buildClouds`), siguiente ciclo.
- **`nightground`**: business y downtown, 12 de las 30 estaciones. Desde la
  cabina manda el suelo 300 u por delante; desde la órbita y el andén, el que
  rodea al tren (la primera versión oscurecía órbitas que no estaban en esos
  distritos). El oscurecimiento por lluvia se aplica encima, sin cambio.
- **`greentone`**: Nara y Nishiki, primavera y verano. El suelo y el talud
  escriben dos juegos de `aTerrOrg` y `GroundToneSwap` copia el que toca al
  cambiar de estación del año: en otoño e invierno vuelve el de la candidata
  (el mismo tirón volvía salmón la paja). El resto del anillo shitamachi
  conserva su verde: deuda anotada.
- **Medido con el build integrado**: nagoya-cab-night 63,41 = +8,6 % sobre
  0.2.3 (58,4; la puerta es +10 % y la candidata estaba en +14 %).

## 14. D3-3 · Techo del tren (tercera reunión de diseño)

Código: `TrainConsist.ts`, una línea de `Game.ts`, `test/trainRoof.test.ts`.
Fusible: `?trainroof=off` (el tren de la candidata, idéntico byte a byte: el
test compara una huella exacta de position, normal, uv e index).

- Techo en gris de techo, dos equipos de aire por coche hacia dentro de los
  bogies y un pantógrafo de brazo único en el coche central. La pletina va de
  0 a 0,18 bajo el hilo en todo el anillo, túnel incluido: el hilo y el
  pantógrafo leen el mismo número, `CONTACT_WIRE_Y`, exportado desde aquí.
- Coste: +1 draw y +564 tri desde el exterior; +0 draws desde la cámara de
  andén. El pantógrafo se recorta con su propia esfera, recalculada en la misma
  pasada que coloca su coche: solo paga su draw cuando está en cuadro. Con el
  tren parado en un andén queda dentro del frustum aunque lo tape la
  marquesina (+1 sin verse). Si una pose pasara su tope, `PANTOGRAPH_ENTERS =
  false` deja el techo y quita el pantógrafo.
- No se pliega en la malla de bogies: se instancia ×6 y saldrían seis.
- Contrato de cabina `data-cab0212` intacto. Haruto firmó la colocación en el
  panel de aceptación (un solo シングルアーム sobre el bogie trasero del coche M,
  codo hacia ese extremo; aire 分散式 hacia dentro de los bogies; techo ねずみ).
- Reptado a tamaño de teléfono (Lena, 667×375, DSF 1,5, `?quality=low`): el
  brazo mide unos 2 px. En la serie de 600 fotogramas el pantógrafo se parte en
  170, y las tiras ampliadas muestran que son los postes de catenaria y el hilo
  cruzando por delante, no reptado. Condición dada por cumplida.


## 15. D3-1 · Cabina horneada por posición y techo fabricado; D3-2 · tinte de hora

Código: `cabBake.ts` (puro, sin three ni DOM), `CabInterior.ts`,
`test/cabBake.test.ts`, `test/cabSky.test.ts`. Fusibles: `?cabbake=legacy|on`,
`?cabceil=legacy|on`, `?cabsky=on` (opt-in).

**Qué sale por defecto: el techo fabricado SÍ, el horneado NO.** D3-1 está
integrado entero, pero su puerta de entrada no pasó: la A/B a ciegas de los dos
fusibles juntos pedía ≥ 9 de 11 con Aiko y con Yui y salió **6 de 11 y 4 de
11**. En las cuatro poses 4:3, 4 de 4 por la nueva con las dos juezas (magnitud
13), y lo que describieron es el techo; en las anchas, indistinguible. Los
siete firmaron después una enmienda, declarada como posterior al resultado
(`docs/panel-equipo/aceptacion-tanda2.md`): `cabceil` encendido por fidelidad
—el tercio superior en legacy es un hueco sin modelar—, `cabbake` en legacy
hasta tener una A/B propia con la puerta escrita antes de medir y `buildMs`
medido en un iPhone ≤ 5 ms. La combinación publicada (`cabceil=on`,
`cabbake=legacy`) mide 20 draws, 3.168 triángulos, 10 texturas y 0 luces. La cabina de la candidata, en un
enlace: `?cabbake=legacy&cabceil=legacy` (el digest de la geometría coincide
con el de `acc8b64`, por test).

**Qué hace el horneado.** La cabina sigue siendo UNLIT, con el sombreado en
colores de vértice. Antes ese sombreado dependía solo de la normal: un valor
por cara. `bakeCabLight` lo multiplica por un factor de posición: factores de
forma hacia la luna (6×2 muestras) y hacia las dos ventanillas (2×2), que salen
de `WINDSCREEN`, `CAB_SIDE_WINDOW` y `CAB_FRAMING`, más oclusión blanda en las
esquinas, con el pupitre como oclusor.
- **Energía por malla, ponderada por ÁREA**, igual que legacy (±2 %, con test;
  hoy 1,0000 en las cuatro mallas). La primera versión normalizaba por lo que
  ocupa el cuadro frontal y la revisión la devolvió.
- **Las caras que nunca entran en el cuadro frontal se quedan en legacy**
  (paredes al lado y detrás del ojo, mamparo trasero): es lo que permite cumplir
  a la vez la media por área y la de pantalla. Decisión nueva, firmada en el
  panel de aceptación.
- **Banda por vértice [0,75, 1,35]** en toda la sala. Solo la cara de la
  cabecera que mira al conductor (`BAKE_KIND.open`) usa la banda abierta
  [0,39, 2,4]; la cabecera se cuadra sobre su propia media en pantalla.
- **Instrumentos y lo que los rodea, en legacy**: binnacle, marcos, biseles,
  mandos y sus bases, tablero, mejillas, alféizar, la franja junto al 時刻表 y la
  pared bajo cada ventanilla. Visera y cabeza de la junta, también.
- **Fabricación del tercio superior** (`cabceil`): cornisa, juntas con
  tornillos, carcasa del 室内灯 apagada con su difusor, ラインデリア de cuatro
  lamas, tapa de registro. 176 triángulos, fusionados en la malla del FORRO
  (mismo material, textura y tinte), añadidos al final: no se mueve ni un byte
  del forro (test).

**Medido.** Contrato `data-cab0212`: 20 draws, 3.288 triángulos (legacy 2.992;
tope 3.500), 10 texturas, 0 luces. Luma de la cabina en pantalla entre −2,4 % y
+0,35 % en todas las poses (puerta ±3 %). Labio de la cabecera frente a su
techo: de 1,09 a 1,54–1,59 (Aiko pedía 1,6 y enmendó a ≥ 1,5 en el panel de
aceptación). Horneado: 4,0–4,6 ms en escritorio, una sola vez, al construir
(6,5 ms con cuatro navegadores en paralelo); sin medir en teléfono.

**Accesibilidad (Lena, 667×375, DSF 1,5, `?quality=low`, con HUD).** La
luminancia bajo los rectángulos del HUD (reloj, TIMETABLE, ON BOARD, palanca y
chip de estación) varía ≤ 0,5 % entre horneado y legacy y el texto blanco sigue
a ≈ 7:1. El contraste de esferas, testigos y NEXT es idéntico. La única zona
que se aclara (+9–11 %) es la franja de cabecera entre la tira superior y la
luna, que no lleva texto. La fabricación del techo no centellea: la cabina va
fija a la cámara.

**Sincronía con el sonido (Diego) — NO «arreglar».** El horneado es estático:
no sabe de noche, de túnel ni de hora (`test/cabBake.test.ts`). La cabina se
oscurece con el mismo multiplicador `room` de siempre, que lee el MISMO
`tunnelF` que recibe `audio.setTunnel` en la vista de cabina. En la cámara fija de andén el sonido sigue el túnel de esa cámara. La reverberación va
0,4–1,2 s detrás **a propósito** (`setTargetAtTime`, τ 0,4 s en `AudioEngine`):
una sala tarda en sonar a sala. Nadie añade un retardo visual para «casarlos»
ni toca ese τ. `bakeCabLight` solo se llama al construir `CabInterior`.

**Dónde se ve, y dónde no.** Se lee en 4:3, donde la cabecera es un tercio del
cuadro; en las poses anchas y a tamaño de teléfono apenas. La mirada
independiente lo puntuó entre ×1,00 y ×1,04.

**D3-2, el tinte de hora (`?cabsky=on`), no sale encendido.** Teñía el forro
con el croma cálido del horizonte, sin tocar la luma, a cero en el túnel (con el
`tunnelF` del audio, sin curva propia) y casi nulo de noche. Dos condiciones
firmadas resultaron incompatibles sobre el verde uguisu: que el matiz no gire
más de 10° (Yui) y que el atardecer difiera en ΔE ≥ 3 (Aiko). Con el guard de
matiz mide ΔE 0,9: nadie lo ve. El panel de aceptación lo dejó de opt-in y
retiró la puerta de ΔE; si vuelve, trabajará en valor y temperatura sobre la
cabecera, sin girar el matiz, y antes tendrá que pasar el Δluma por frame en la
boca del túnel (≤ 1 %; la candidata ya está en 2,6–3,3 % a 30 fps, sin tinte).


## 16. La cuarta tanda (D4): por qué tiene otras reglas

Acta: `docs/panel-equipo/acta-diseno-0.2.4-ronda4.md`. La tanda anterior (D2 y
D3) midió ×1,2 sola: ocho paquetes correctos que no se veían, porque cada
perfil añadió una condición de neutralidad y la suma los dejó invisibles. La
cuarta reunión cambió la regla, y conviene no olvidarla al tocar estos
sistemas:

- **La primera puerta de un paquete es que se vea**: ≥ 13 (con el build
  anterior en 10) a la primera mirada de alguien independiente, en las poses
  que reclama.
- **Una condición solo se admite si protege un daño con nombre** (lectura
  ferroviaria —como suelo para la vía, el andén, el 駅名標 y los carteles, no
  como techo para lo demás—, accesibilidad, presupuesto, determinismo, acabado)
  y dice cómo se mide. «Igualar el valor», «energía neutra» o «±3 % de luma» no
  son condiciones.
- Ninguna puerta de A/B se reescribe después de medir (regla de producción,
  nacida de la A/B de cabina, §15).

Medido sobre el build integrado (los cinco paquetes), 66 poses, contra la
candidata publicada: draws **−2 a 0 en todas** (sigue sin dibujar más que
ella), triángulos +38k a +53k, las mismas 155 claves de programa, pase de
sombra con los mismos draws, texturas +0,42–0,44 MiB.

## 17. D4-2 · Frente de calle alto

Código: `cityFabricLayout.ts`, `cityFabric.ts`, `fabricContract.ts`,
`test/cityFabricTall.test.ts`. Fusible: `?fabrictall=off` (el tejido de D2-2,
exacto en plan, energía y hashes). `?fabric=off` sigue quitándolo todo.

- **Bajo y torre.** En el flanco de la cámara exterior, cada lote de la fila 1
  es un bajo de UNA planta con la cara a 9–11,6 u y una torre de 7 a 14 plantas
  detrás (4 a 8 en mid). En el flanco contrario, una pared de 4 a 8 plantas
  desde 9 u. La fila 2 sube a 8–16 (5–9 en mid). Kioto sigue bajo.
- **Por qué solo un flanco tiene pared**: la cámara exterior tiene que ver el
  tren entero (`orbitBlocks` contra `ORBIT_VIEWS_START`, el rumbo con el que
  arranca). El flanco espejo queda «medido y declarado»: 38 de 262 lotes de la
  fila 1. Los bajos de dos plantas nunca dejan libre la línea a los bogies: no
  hay ninguno.
- **La ventana del neón de D2 ya no existe.** Eran 190 × 30 u vacíos a los dos
  lados de cada estación, dos tercios de lo que miran las poses. Ahora se
  protegen los 70 m propios de la estación, el suelo de cada poste de neón y su
  línea desde la cabina. Las posiciones de los postes salen de REPETIR los
  dados del flujo `signage` (mismo `mulberry32`, misma semilla, sin reclamar el
  flujo): si alguien añade un dado de signage antes de `placeNeonSigns`, la
  repetición se desfasa. Un test fija que Scenery lo usa una sola vez.
- **El canal de energía es un CONTRATO** (cabecera de `cityFabric.ts`): en el
  color de instancia, la media es el sombreado de fila, `r − b = 1 − energía`
  (siempre ≥ 0,01 en el tejido; por eso youth vale 0,96 y no 1: con 0 el
  sombreador lo leería como una torre gris), y `g` frente a `(r+b)/2` es el
  plano de fila. D4-3 y D4-4 lo leen. Lo audita el builder (`data-fabric`,
  `energyFaults`) y un test sobre los pools que construye de verdad.
- De noche la calle queda encendida: 0,6 fuera de youth (era 0,22) y 0,96 en
  youth.
- Medido: 0 draws, triángulos −800 a −1.200, pase de sombra +28 triángulos
  (dos pinos; declarado), p95 de escritorio +1,7 % de día y +1,0 % de noche.
- **Su ingeniero no da por pasada la puerta de «se ve»**: 12, 12, 12, 12, 12 y
  11. Lo que la limita: la regla de la órbita, las filas de casas de Scenery
  (4 a 46 u) en los tramos mid y el mar en Kamakura.

## 18. D4-3 · Familias de acabado y rótulos con voz propia

Código: `facadeShader.ts`, `facadeLayout.ts`, `City.ts`,
`test/facadeLayout.test.ts`, `test/facadeKanban.test.ts`. Fusible:
`?facadefam=off` (colores, clamp y rótulos de antes; `?facade=legacy` sigue
existiendo y gana).

- **Cinco familias por edificio** (hormigón blanco, azulejo ocre, prefabricado
  carbón, muro cortina oscuro, cristal con retícula), elegidas con un hash de
  semilla FIJA sobre la semilla que cada fachada ya llevaba, y resueltas en el
  VÉRTICE: ningún hash nuevo por fragmento, ningún define, los mismos dos
  programas. Solo en volúmenes de más de 2 plantas: los bajos y las casas
  conservan el muro de distrito. Cerca de la vía no sale blanco (el blanco es
  el plano lejano); los distritos quiet no llevan muro cortina; junto a la
  estación de Tokio no hay azulejo.
- **Rótulos**: se quitó «el rótulo iguala el valor de su fachada». De día
  tienen valor propio; de noche, energía propia en youth y downtown por un
  uniform por material de distrito (`uFacKanbanNight`, 2,2), que pone `City` y
  NUNCA se decide con un umbral sobre la energía del lote. Downtown gana una
  banda de paneles que sube por la pared alta.
- **La cuña del 駅名標.** Ningún edificio dentro de una cuña delante de cada uno
  de los 30 puntos de parada, del lado del tablero (hasta 42° y 165 u), lleva
  rótulo ni letrero de tienda. Es estática en el mundo: esos edificios pierden
  los rótulos también desde fuera. Medido, píxeles de rótulo dentro del rect
  ampliado del tablero: Nagoya 761 → 0, Dōtonbori 603 → 0, Hiroshima 1.095 → 9
  (un edificio más allá de las 165 u; alargar la cuña dejaría sin neón la pose
  de Dōtonbori, que está a 161 u de la parada de Fushimi).
- **Carteles de aproximación** (`KANBAN_APPROACH_BOX`, salió de la medida del
  conjunto): un edificio ruidoso cuyo solar entra en la caja de detrás de un
  cartel 500/250/100 (de 2 u antes a 72 u después, de la valla a 46 u) guarda
  la regla silenciosa, igual que en la cuña. `Scenery` rellena `uFacBoards`
  una vez con los carteles que pueden tener detrás un material ruidoso
  (`cityFabricLayout.loudBehindBoard`: el material lo reparten el tramo de
  SALIDA para las torres de City, el POOL para los lotes del tejido y la zona
  para los bloques de autor — no la estación del cartel; la primera versión
  miraba solo la zona y dejaba fuera los 100 de Karuizawa, Sendai y Otaru).
  Hoy son 18 de 55; el tope es 24 (en desarrollo lanza; en producción lo
  registra y sigue con los 24 primeros).
  Dōtonbori de noche: 675 px de rótulo tras el «250» → 0. El bucle va detrás
  de la rama `kLoud > 1`: solo corre en los materiales de distrito ruidoso.
- Accesibilidad, con test: todo color de rótulo y las dos tintas a ΔE2000 ≥ 15
  de los colores de señal, también en deutan y protan; nada parpadea; ≤ 0,3 %
  de la luna en blanco quemado con D4-2 integrado.
- Coste: 0 en todo en las 66 poses. p95 de escritorio en Dōtonbori de noche
  +3,9 %. Los bucles por vértice (64 puntos de vía, 30 paradas y 24 carteles) no están
  medidos en teléfono; el recuento de ALU es a mano.
- No entregado: las ventanas del borde de autor de Susukino (`ArtPass021`).

## 19. D4-4 · La franja junto a la valla

Código: `nearRowLayout.ts` (plan puro), `nearRow.ts` (mallas), una llamada en
`Scenery.ts`, `test/nearRow.test.ts`. Fusible: `?nearrow=off`. Flujo propio:
`near-row`.

- 1.633 piezas entre 8,5 y 14 u del eje (18 u en quiet): casas y 物置 con
  tejado, 蔵, graneros, muros, setos, huertos, cocheras, 自販機 sin librea y
  aparcabicis. Dos mallas fusionadas (`near-row-houses`, `near-row-pieces`),
  sin sombra, sin emisión, 32.412 triángulos que se dibujan SIEMPRE (abarcan el
  anillo: el frustum no las recorta).
- Se construye después del tejido y lee su plan (`getFabricLots()` con
  `podium`): se retira de donde hay bajo, casa de Scenery, poste, bosquete, los
  70 m de estación con su cámara, trinchera, paso a nivel y carretera. Líneas
  de visión con las piezas como sólidos: 0 cortes.
- Los carteles de aproximación conservan su contraste porque las piezas se
  DESPLAZAN fuera de la ventana de detrás (cambiar de tipo fallaba a una de las
  dos horas). En el lado de los postes hectométricos, lo que queda bajo el rayo
  del poste se mantiene en el valor del suelo.
- **Detrás del 駅名標 del maquinista** (`NEAR_ROW.driverBackdrop`, salió de la
  medida del conjunto): pasado el andén, en el lado de puertas y durante 95 u,
  la franja viste el traje oscuro del lado de los carteles y no levanta más de
  3 u — muros, setos, cobertizos y tejadillos; ni casa, ni 蔵, ni granero. Una
  casa blanca de dos plantas dejaba ese cartel blanco sobre blanco en
  Dōtonbori (2,16 → 1,72, bajo el suelo de 2:1). El plan es un paseo con un
  solo flujo por lado: la regla re-reparte la franja entera aguas abajo.
- **De noche** (`NEAR_ROW_NIGHT`, `?nearrownight=off`): las piezas fundidas bajan
  su albedo a 0,12 con `DayNight.lampFactor`, como las fachadas (0,1). Sin
  eso, un cobertizo claro era lo más brillante sin luz propia junto a la vía
  (71–83 sobre un suelo de 12 en Kiyomizu a las 18:45, según el recorte; ahora 14:
  `docs/rc/rc-0.2.4/franja-noche.json`). No en invierno:
  la nieve no toma multiplicador de noche. Las casas de la franja van en el
  sombreador de fachada y ya lo hacían; siguen sin ventanas encendidas.
- Los tejadillos de aparcamiento y aparcabicis son gris medio (`shelterRoof`),
  no casi blancos.
- **No cumplido, declarado**: construirla tarda ≈ 73 ms en escritorio (el tope
  del acta eran 40; `buildMs.nearRow` lo trae en cada log); 4 de 114 lecturas de postes hectométricos (de 1 a 2 px de
  ancho) quedan bajo su contraste de hoy; y a ojo de su ingeniero llega a 13 en
  Tokio y Kamakura pero no en Fukuoka (11) ni en la cámara de andén (11,5).

## 20. D4-5 · Parcelas en el sombreador del terreno

Código: `terrainMaterial.ts`, `terrainArt.ts` (paleta, hash y `parcelAt`, la
gemela pura del sombreador), `test/terrainArt.test.ts`. Fusible:
`?parcels=off` (el suelo de antes, píxel a píxel). Levanta, por voto de los
siete, el veto de «nada pintado en el suelo»; no toca `MINERAL_CALM` ni el
búfer de color que repintan las estaciones.

- Celdas de 15 a 40 u en coordenadas de mundo, con filas en aparejo. En
  orgánico: 田んぼ inundados en primavera que toman el color del cielo (arroz en
  verano, dorado en otoño, rastrojo o nieve en invierno, por un uniform que ya
  mueve `setTerrainSeason`), 畑 con surcos y 段々畑 en ladera. En mineral:
  solares de grava, tierra y asfalto con plazas.
- **Agua solo en llano** (normal del mundo con y ≥ 0,98): en un talud el
  arrozal pasa a 畑.
- **Nada inundado bajo una casa o un árbol**: la primera vez que se construye
  el programa de terreno, el material recorre la escena terminada UNA vez y
  marca cada huella estática cercana a la vía en una tabla de 32.768 bits que
  viaja como constante dentro del texto del sombreador (ni uniform, ni
  textura, ni CPU por frame; ≈ 290 ms una vez en escritorio). Es un filtro de
  Bloom: ≈ 7 % de los arrozales libres pasan a 畑 por colisión. Si un builder
  añadiera objetos estáticos después del primer render, no los vería.
- Protege la vía: nada a menos de 9 u del eje; ninguna línea de un lado
  enfrentada con otra del otro (≥ 6 u de desfase, anillo entero); nada a menos
  de 30 u del 踏切; ningún tono a ΔE < 15 de los verdes y amarillos de señal; a
  las 22:00 el agua es más oscura que el suelo de al lado; moiré a 80 km/h no
  peor que una referencia con supermuestreo 4×.
- Coste: 0 draws, triángulos y texturas; mismas claves de programa. p95 de
  escritorio en Nara +2,5 %.
- **No cumplido, declarado**: el tope de 30 ALU por píxel (a mano, 150–200 en la
  cinta del terraplén; decide el teléfono y `?parcels=off` es el peldaño); el
  agua lejana no converge a la banda de niebla con ΔE ≤ 3 (tirar de ella hacia
  la niebla era lo que la hacía leerse como nieve); y a ojo de su ingeniero
  solo Nara pasa de 13.

## 21. D4-1 · Vista de cabina amplia

Código: `cabView.ts` (estado), `framing.ts` (puro), un export en
`CabInterior.ts`, `UI.ts` (fila de Pausa), i18n, `PerfLog.ts`, dos puntos de
`Game.ts`; tests `cabView`, `framing`, `perfLog`. Fusible:
`?cabview=classic|wide`.

- **El defecto es la clásica, exacta, y lo decide Rubén.** La amplia es una
  opción del jugador en Pausa («Vista de cabina: clásica / amplia»; en japonés
  標準／ワイド), también en el build de tienda, guardada en `yamanote-cab-view`.
  Orden: URL > `?canon` (clásica) > preferencia > defecto. La URL no se guarda.
  `?frame=legacy` gana a todo.
- Es un RECORTE: lente más cerrada y desplazamiento de vista. El ojo, la luna,
  las ventanillas y el tren por fuera no se mueven.
- La lente no es un número escrito: sale, en tangentes desde el ojo, del labio
  del parasol y del bisel más bajo (`CAB_INSTRUMENT_EXTENT`, derivado de las
  cotas del pupitre). A 640×480: 57,3° y desplazamiento 0,28; la luna pasa del
  40 % al 56 % del cuadro. En teléfonos apaisados el solver ya cierra la lente
  alrededor del HUD y cambia poco; exterior y cámara de andén, nada.
- La vista EFECTIVA y su origen (url, pref, default, canon) viajan en
  `data-frame` y en la cabecera de cada PerfLog.
- Declarado: en 4:3 con HUD, la columna de la palanca tapa media pantalla de
  次は/NEXT en la amplia (54 % libre; en la clásica el tapado es el testigo
  戸締); queda un salto de lente en ventanas de 480 px de alto entre 645 y
  646 px de ancho; y ningún teléfono la ha medido.

## 22. La quinta tanda (D5): qué entró, qué quedó apagado y por qué

Acta: `docs/panel-equipo/acta-diseno-0.2.4-ronda5.md`. Informe con todas las
medidas: `docs/panel-equipo/informe-integracion-tanda5.md`. Dos reglas la
gobernaron: la primera puerta de un paquete es que se vea, y la tanda no puede
costar más GPU de escritorio que lo publicado (regla 6).

**Cómo se decidió cada valor por defecto.** No por paquete sino sobre el build
INTEGRADO: una mirada a ciegas por grupo de fusibles (jueces sin contexto,
todo encendido contra el mismo build con un grupo apagado;
`docs/panel-equipo/mirada-tanda5/`) y parejas de GPU contra el árbol publicado
servido en la misma sesión (`docs/rc/rc-0.2.4/gpu-tanda5.json`). Encendido lo
que se prefiere y no cuesta; apagado, con su fusible, lo que no se ve o cuesta.

**D5-2 · fachada** (`facadeShader.ts`, `facadeLayout.ts`, `kanbanGlyphs.ts`,
`cityFabric*.ts`, `ArtPass021.ts`).
- `aFacStatic`: lo que una fachada sabe una vez (familia de acabado, si está
  detrás de un cartel o de un 駅名標) se calcula en CPU una vez por pool y
  viaja en un atributo instanciado, marcado `derived` (fuera de la huella).
  `prepareFacadeStatic(scene, renderer)` lo contesta para TODOS los pools antes
  del primer render (Game, justo antes de `setCameraMode`): contestado dentro
  del primer dibujo, el pool cambia de geometría con el frame ya proyectado y
  ese dibujo se retiene — el primer render salía sin edificios. Un pool que
  llega tarde (un trozo de `?sectors`) adopta el atributo que ya trae.
- Lo CONSTRUIDO (`facdepth`): balcones de la fila 1 como cajas del mismo pool
  (78 en el plan alto; pasan el mismo control de órbita que su lote) y el
  borde terminado de Susukino en la malla fusionada art021 (toldos bajo la
  cota de los 袖看板, escaparates enmarcados).
- Lo PINTADO (`facreveal`, apagado y fuera del programa): ver «la lección».
- Rótulos con letra (`kanbantext`): atlas R8 de glifos (~85 KiB), dieciséis
  palabras de comercio genéricas, ninguna marca; por debajo de 8 px de celda
  (12 para kanji densos) el rótulo es el panel liso de antes.

**D5-4 · noche y calle** (`neonAtlas.ts`, `glowCards.ts`, `streetLife.ts`,
`Passengers.ts`, `AudioEngine.ts`, `Game.buildStreetNight`).
- 袖看板 fusionados en la malla de neón (flujo `neon-sode`), con halo y, en
  suelo libre, un charco de luz. No se cuelgan detrás de un 駅名標 ni de un
  cartel de aproximación, ni atravesando el tendido eléctrico o sus crucetas,
  ni dentro de un balcón (Game les da un superconjunto de los balcones que se
  pueden construir), y bajo un alero se separan lo que vuela el tejado.
- Peatones y bicis (hasta 105 activos; dinámicos, fuera de la huella; las
  plazas, sembradas en `street-life`). Una plaza exige suelo pisable en ella y
  en sus cuatro vecinas a 2 u: nadie en un arrozal, un 畑 ni sus bordes. En un
  solar con plazas pintadas se cruza andando y nadie se queda de pie. El
  muestreador de suelo es gemelo del de la franja (`nearRow.ts`): 0 con
  `?groundtone=off` y en trinchera, sin suelo con `?parcels=off` — por eso el
  peldaño `?groundtone=off` deja la calle casi vacía (1.053 plazas de 8.522):
  en una sonda bajada a ese peldaño, la falta de gente no es una regresión.
- Rumor de calle: una capa más de fondo, que baja detrás del menú de pausa
  como las demás.
- `buildMs.street` en la cabecera del PerfLog (rejilla de obstáculos, rótulos
  y plan de plazas; ≈ 100 ms en el escritorio, `null` con los dos fusibles
  apagados).

**D5-3 · suelo** (`terrainArt.ts`, `terrainMaterial.ts`). La tabla de ocupación
de las parcelas es una DataTexture de 32×64 leída con `texelFetch`
(`parcelfast`); sus bytes se publican a la huella del mundo en las DOS rutas
(`userData.worldBytes`), así que el fusible no cambia el hash. El cambio
declarado (`lots`) queda apagado. Trampa encontrada y comentada en el código:
ANGLE/Metal compiló mal `(h >> 16u) % 3u` sin enmascarar el byte.

**D5-1 · barrio** (`nearRowLayout.ts`, `nearRow.ts`). Entra apagado
(`rowlife`, `rownight`, `rowcars`). La primera versión oscurecía las casas —
la condición de accesibilidad aplicada a las paredes solo dejaba madera
tostada y pizarra — y la mirada a ciegas la juzgó PEOR de día en cinco poses.
La segunda vuelve a las paredes claras publicadas y varía por tejado; es
neutra de día y suma de noche. Con ella quedan sin efecto, para las paredes
claras, tres condiciones del acta (jerarquía cara ≤ balasto + 40, ΔE ≥ 8 entre
revestimientos, ΔE al pie de la fachada): al pie da 8,65–8,67, lo mismo que la
paleta publicada, y el test lo fija como suelo.

**D5-H · HUD de la vista amplia** (`style.css`, `UI.ts`, `cabViewHud.ts`,
`optionGroup.ts`). Todas sus reglas cuelgan de `:root.hud-rc.cabview-wide`: la
vista clásica no cambia. La clase la pone la vista EFECTIVA: si el solver
amplio no encuentra lente y cae a la clásica, Game se lo dice al HUD
(`setEffectiveCabView`) y resuelve una segunda vez contra el HUD clásico —
solo en un re-encaje, nunca por frame. Filas de opciones de Pausa y Atmósfera:
`role=group` con nombre y `aria-pressed`.

**La lección de la tanda.** El coste de un fragmento no se apaga con un
uniform. El hueco de ventana estaba entero dentro de `if (depthK > 0.0)` y
costaba +9,8 % del frame en paradas de ciudad con su fusible apagado (8 de 8
parejas; encendido de verdad cuesta +6,2 %); no lo
vio el recuento a mano de operaciones ni la medida del paquete contra sí
mismo, y a mediodía en las once poses de la regla tampoco se notaba. Lo
encontró la pareja contra el árbol publicado, de noche y en ciudad, y una
bisección. Tres cosas quedan como método: la referencia de una medida de coste
es el árbol PUBLICADO servido al lado, no el propio árbol con fusibles; se
mide también donde el sistema llena el cuadro; y un fusible que promete «no
cuesta apagado» se comprueba apagado.

**Lo que no se hizo o no se consiguió.** El «se ve» por paquete no lo pasó
ninguno (§2 del informe). Los coches no entran en cuadro. Las ventanas
encendidas de las casas, el 畑 de la terminal de Tokio y el lila de Kiyomizu
siguen como en lo publicado. Ningún teléfono ha medido la tanda.

## 23. Personajes: todos sprites, y vivos (2026-12-01 → 12-11)

Lo que pidió Rubén: todos los personajes en 2D y no con las figuras 3D de
prueba («aparecen ambos»); que se muevan más («están estáticos»); «bullicioso
en ciudad y algo más sosegado en rurales»; y los colegiales de mochila y
gorrito amarillo, que faltaban. Informe con las medidas:
`docs/panel-equipo/informe-personajes-2d.md`; cifras en
`docs/rc/rc-0.2.4/personajes-2d.json`. No es una tanda gráfica: no cambia ni
un triángulo del mundo estático (huella idéntica en las cuatro estaciones del
año) y no añade draws.

**Cuatro fusibles** (`gfxFlags.ts`): `npc3d` (apagado; `?npc3d=on`), `npcLife`
(encendido; `?npclife=off`), `schoolKids` (encendido; `?kids=off`) y
`walkAround` (apagado; `?walkaround=on`). Con `npcLife` y `schoolKids`
apagados la calle es la publicada al número — mismo plan, mismas
escrituras y mismos dados, fotograma a fotograma, contra una copia del árbol
publicado (`test/fixtures/streetLife-5d231f7.ts`).

**Todo en 2D** (`Passengers.ts`, `HybridPassengers021.ts`). Las figuras
híbridas de 0.2.1 ni se construyen: `hybridReport` es `null`, `aModel` se
queda a cero y la clase solo tiene dos mallas (sprites y sombras). Colas,
empleado, calle y niños salen en un draw instanciado. Los colegiales son dos
filas nuevas de la hoja (niño y niña, seis fotogramas, gorra amarilla y
ランドセル), puestas DESPUÉS de la del empleado para no mover las nueve
publicadas; con `?kids=off` la hoja vuelve a medir lo de antes.

**El andén** (`PLATFORM_LIFE`).
- Quien está de pie conserva el balanceo del sombreador (`MODE_IDLE`) y la
  vida va encima: mirar a un lado, girarse hacia el tren que llega, cambiar el
  peso, medio paso, un paso fuera de la fila y vuelta, un paseo por detrás de
  la cola. Dos cadencias: `urban` (downtown, youth, business: inquieta, alguno
  paseando) y `quiet` (green, shitamachi, bay: gestos lentos, casi nadie
  pasea).
- El tren a menos de `calmUnits` (150 u) devuelve a todos a su plaza; durante
  la llegada solo cabe medio paso dentro de la plaza (≤ 0,25 u, nunca hacia el
  borde). Con el tren parado y al abrir puertas la coreografía es la
  publicada, y sube exactamente quien se veía esperando (test en las 31
  estaciones).
- Un andén vive solo si su centro está a menos de `reach` (160 u) del ojo y
  su esfera en el encuadre; si no, se asienta una vez y no escribe.
- Cada andén sube SU bloque (18 plazas) de `aOffset`/`aData`/`aMisc`
  (`UploadRanges`); el búfer entero sube una vez, al crearse. `onUpload` vacía
  los rangos; un contexto WebGL restaurado pide la subida entera.
- Un paseo es una reserva (`room` 0,65 u contra todos los demás, contando su
  plaza y lo que les queda de recorrido); nadie atraviesa una columna, un
  banco ni un poste del kit (`setPlatformObstacles`, `routeClear`), ni pisa
  hacia el borde.
- **Lo que plantan los pases de arte también es obstáculo.** En Susukino,
  Nishiki y Nara el andén lo viste `ArtPass021`/`ArtPass023`, no el kit, y la
  vida no sabía de sus columnas: un paso de la cola acababa dentro del pie de
  una columna de la marquesina (el «banco» que vio el medidor en Susukino).
  Las tres estaciones de autor viven ahora en `artStations.ts` —las mismas
  llamadas, en el mismo orden, cargables bajo node— y `artPlatformObstacles()`
  entrega sus cajas a `setPlatformObstacles` (Susukino 18 → 38 cajas, Nishiki
  20 → 42, Nara 20 → 58). La geometría dibujada no cambia ni un byte
  (`test/platformArtObstacles.test.ts`). Precio: en Nara hay menos sitio
  libre donde dar el paso y la cola queda más quieta (cambios por figura
  −21 % a −30 % con la cámara de andén; pasea rara vez: 4 de 12 cargas a
  mediodía, ninguna a las 7:00). En Nishiki la diferencia no se mide.
- **Rodeo al subir y al bajar: construido, apagado** (`?walkaround=on`,
  `walkAround.ts`). Quien baja y quien sube anda en línea recta, como en lo
  publicado, y por tanto puede atravesar una columna. El rodeo existe y pasó
  dos revisiones (nadie vuelve sobre sus pasos, velocidad nunca mayor que la
  del andante publicado más rápido, sube exactamente la misma gente, rutas
  planificadas al cargar), pero nadie lo ha mirado a ojo en el build
  integrado ni medido en un teléfono, así que sale apagado (regla 13 de
  AGENTS). Apagado es el paseo publicado fotograma a fotograma
  (`test/walkAroundFuse.test.ts`, 30 estaciones × 4 tiempos de puertas).
- **Medido en el árbol integrado** (12-10, `eb38a2b` contra lo publicado
  `3e39ec6`, un medidor y un verificador con guiones distintos, llegadas con
  frenada real y visibilidad por rayo;
  `docs/rc/rc-0.2.4/personajes-2d-anden.json`). Al llegar en cabina a las
  8:00, en ciudad cambian 1,3–2,1 figuras por pareja de fotogramas separados
  0,5 s y en lo tranquilo 0,3–0,5; en lo publicado, 0 en todas. Sube
  exactamente quien esperaba en 36 de 36 llegadas (y ninguna figura vista por
  rayo en la aproximación se quedó sin subir). La cola no pisa ninguna caja
  (0 muestras; sin las cajas de arte, 291–355 en Susukino y 104 en Nara).
  Subidas a la GPU en un viaje Tokio→Nara: media 1,5–1,6 KB por fotograma,
  p95 3,0 KB y nunca el búfer entero, frente a 2,2–2,4 KB, p95 16,4 KB y el
  búfer entero en el 12–13 % de los fotogramas de lo publicado. Ninguna de
  72 poses tiene un draw de más (Susukino y Nishiki, 6 menos). **Lo que NO
  se gana, declarado:** parado en cabina no se ve a nadie de la cola (0 en
  36 de 36 paradas, igual que en lo publicado: queda detrás del maquinista);
  llegando, nadie se aparta más de 0,23 u de su plaza; los paseos (hasta 7 u)
  solo se ven por la cámara de andén con el tren lejos, y ahí las figuras
  miden pocos píxeles. La medida encontró además un fallo, ya arreglado: un
  colegial se volvía adulto a la vista cuando el reloj cruzaba las 9:15 con
  la figura a 112–118 u del ojo (unos 6 px; 18 casos en 36 llegadas que
  cruzaban el final de la ventana). La guarda de `dressPlatformKids` era el
  corte de sprites (110,5 u); hoy es `KID_DRESS_SIGHT` (220 u), con su test.

**La calle** (`streetLife.ts`).
- El bullicio es del distrito de la zona donde está el ojo
  (`streetBustle(estación)`): downtown y youth 1, business 0,9, bay 0,45,
  shitamachi 0,1, green 0; 錦市場 lleva 0,85 propio. De él salen el paso
  (con prisa / normal / lento), cuántos se paran y cuántos van acompañados.
  Con vida el número de gente es el mayor entre el del bullicio y el
  publicado: ninguna calle de ciudad ni de autor queda más vacía que antes.
- Un caminante tiene zancada propia: el ciclo de andar avanza por el suelo
  recorrido, así que los pies no patinan a ningún paso; se para un momento y
  sigue; el que está de pie cambia el peso y se gira.
- La gente se gasta donde la cabina mira: llegadas por delante de la cámara y
  fuera de la vista, preferencia por el frente de calle (nada sólido entre la
  plaza y la vía), y quien queda 25 u por detrás y fuera de la vista se va.
- **Zonas tranquilas** (`STREET_QUIET`): no hay acera, hay el camino pegado a
  la valla del corredor (0,8 u por detrás de ella, solo donde hay valla), 14
  plazas de día y 2 de noche, tres de cada diez de pie, nadie con prisa, y la
  multitud de la ciudad vecina no se derrama (`spill`). Detrás de los muros
  de la colina (石垣) no se pone a nadie.
- **Colegiales** (`SCHOOL`): fila de 3 a 6 en un sentido, 1,1 u entre uno y
  otro, a 1,1–1,3 u/s, escala 0,70–0,76. Ventanas 6:45–9:15 y 14:00–17:15;
  entre ellas una 遠足 de 5 a 7 con un maestro en cada extremo, en dos de
  cada tres zonas por hora; ninguno de 19:00 a 6:30. La fila elige caminos
  que la cabina ve (tres ojos sobre la vía a 20, 40 y 70 u, contra
  `world.blocked`; peso 12) y con sitio para andar (`walkFree`); donde no los
  hay, de tres a cinco esperan juntos en un tramo corto que sí se ve
  (集合場所). Una fila se va entera, por el extremo que la cabina no ve. Un
  adulto que la encuentra se aparta hacia un lado que el plan validó; sin
  lado libre la sigue, espera o la fila gira una vez (`turnCool`).
- **Un grupo que espera está vivo y acaba andando** (última vuelta, 12-04:
  lo primero que se veía al abrir el juego —Tokio, 7:30, parado— eran dos
  grupos de 集合場所 inmóviles veinte segundos). Tres causas, tres arreglos:
  parado en una estación los ojos de aproximación caen DENTRO de su cáscara
  y todo camino largo daba vista 0, así que al cortar de cámara un camino con
  la mitad de sus plazas en el encuadre cuenta como visto (`runInFrame`); el
  plan enlaza cada tramo de espera con el camino de fila más cercano a menos
  de `linkReach` (12 u), sondeando el cruce cada 0,5 u y a `linkClear` (1 u)
  de cualquier otro camino, y un grupo que lleva `gatherWait` (5–9 s) echa a
  andar como fila por ese enlace (`setOff`, `walkToLink`; quien cruza y los
  adultos se ceden el paso: `crossHold`, `makeWay`); y mientras espera cada
  niño hace algo cada 0,9–2,2 s (`mill`): se gira hacia el amigo más cercano,
  da un paso de hasta 0,9 u a lo largo —o a un lado solo donde el plan lo
  validó—, marca el paso o cambia el peso; los pies siguen al suelo recorrido,
  nadie se desliza. Donde no hay enlace válido (Kamakura, parte de Nagoya) el
  grupo espera y se mueve en el sitio, no anda.
- **Una fila no hace guardia.** Gira como mucho una vez cada `turnAgain`
  (32 s); si llega antes a un extremo o topa con un adulto que no puede
  pasar, se queda allí como grupo que espera y luego vuelve. La que se va a
  casa se para en fila en el extremo (`endGap`) y sale de uno en uno fuera de
  la vista. Un camino no lo comparten nunca dos grupos (test de invariante).
- **A un niño se le ve entero o no se le ve** (cuarta vuelta, 12-05). Lo
  primero que veía quien abría el juego —Tokio, 7:30, parado— era una fila de
  colegiales pasando detrás de unos bloques bajos: solo asomaban las gorras
  amarillas, 8–11 s. La vista de un camino se decidía con un rayo a la altura
  de la cabeza, y un niño mide 0,7 de un adulto. Ahora el plan **vela plaza a
  plaza** (`SCHOOL.veil*`): desde ojos cada 12 u, de 12 a 108 u antes de la
  plaza, pregunta caja a caja (`lowAcross`, con la planta real de cada caja)
  si algo de menos de 2,4 u corta la línea a la cintura o a los pies mientras
  la línea a la gorra pasa libre. Cuentan también el bordillo de la valla del
  corredor (su barandilla no esconde a nadie) y la losa del andén
  (`platformHides`). Lo más alto esconde al niño entero, y eso está
  permitido. Los niños se quedan en el tramo sin velo más largo de su camino
  (`kidLo`…`kidHi`); el resto es de los adultos. **Precio, declarado:** los
  caminos de fila elegibles pasan de 330 a 213 y los tramos de 集合場所 de
  287 a 188; Uji y Shirakawa-gō se quedan sin colegiales y Ginza sin camino
  de fila a la vista (le queda un tramo de espera). A los adultos no se les
  aplica: las cabezas de adulto sobre los bloques del arranque de Tokio
  siguen como en lo publicado (9,8 % de las muestras frente a 8,8 %).
- **Niños y adultos se ceden el paso en los dos sentidos.** Un grupo que
  espera ocupa sitio: el adulto que llega lo rodea por un lado validado,
  espera o da la vuelta (`adultCloser`, `passRoom` 0,92 u), y el niño que da
  vueltas por el punto de reunión retrocede o se para ante un adulto; una
  fila que pisaría a un adulto espera y, pasados 1,5 s, gira (`holdOver`).
  Un adulto encajonado entre dos grupos no los retiene (`boxed`,
  `fileGoingBy`). Medido con la clase real, 2,27 M de fotogramas: pares
  adulto–niño a menos de 0,9 u con el niño a la vista, 49.449 → 0.
- **Nadie a la vista se queda congelado.** Quien está de pie en la calle
  vuelve a dibujarse con el balanceo del sombreador (modo 0, como en lo
  publicado y como en el andén); quien anda cambia de pie por el suelo que
  recorre a cualquier distancia; la fila que espera para irse a casa
  (`homeWait` 5–9 s) hace lo que un grupo que espera, y un niño que lleva
  demasiado sin moverse da un paso forzado. Máximo sin cambiar a la vista:
  adulto 45,0 s → 1,3 s, niño 8,85 s → 0,75 s; deslizamientos con el mismo
  fotograma, 308 → 4.
- **Cierre antes del panel** (12-10, `2413d75`; dos revisiones adversarias
  contra `eb38a2b`). Cuatro cosas:
  - *El plan y `update()` cuestan menos con los mismos números.* El velo
    preguntaba a la rejilla 1,2 M de veces por carga, el 97 % para nada:
    «`veilRun` sondas seguidas» se contesta preguntando una de cada `veilRun`
    y, alrededor de la que responde, sus vecinas (`probesInARow`), y cada
    celda lee sus cajas por la altura de su tapa. El plan es idéntico campo a
    campo (30 campos) en 12 configuraciones —4 semillas × fusibles
    encendidos, `kids=off`, `npclife=off`— y la traza de búferes idéntica en
    4 × 288 recorridos. Plan en el navegador: 248,6 → 179,4 ms de mediana
    (n = 6 + 6 alternando; el objetivo de 140 ms NO se alcanzó: el resto está
    en el velo y en la rejilla). `update()` en node con el plan real:
    0,026–0,027 → 0,021 ms por fotograma.
  - *Cada guarda tiene un test que falla sin ella.* De 55 mutantes mueren 50
    (antes, 18 de 36); los cinco que quedan son equivalentes o inalcanzables
    y están nombrados en el informe. El velo CON rejilla tiene mundo de
    prueba propio (`test/support/veilWorld.ts`): los mundos de muros
    contestados por columnas nunca llegaban a ese camino.
  - *La batería vuelve a caber en un minuto.* `test/npcLife.test.ts` pasó de
    528 s a 50 s sin perder un test (un solo test barría 358 s); `npm test`
    entero, 1186 tests en 55 s. El despliegue ejecuta `npm test` antes de
    construir: una batería de nueve minutos es un despliegue de diez.
  - *Dos arreglos de comportamiento que encontraron los tests nuevos.* El
    paso forzado de un niño que espera miraba si se acercaba a un adulto
    desde la plaza de un amigo, no desde el paso; y una fila que descansaba
    en el extremo de su camino seguía dando vueltas con la espera ya cumplida
    en vez de volver (la espera más larga en un extremo, con los planes
    reales: 61 s → 27,8 s; mediana 15,6 s, p90 26,0 s, n = 140). Mientras un
    adulto retiene a uno de sus niños fuera de su plaza la fila sigue viva
    (`millHeld`, `groupHeld`) y vuelve en cuanto lo sueltan. Contra `eb38a2b`
    cambia por esto un tercio de los recorridos con el plan real (91 de 288
    con la semilla por defecto, 119 de 288 con otra); con vida y niños
    apagados, 0 de 288.
  - *Lo que NO se arregló, declarado.* El grupo de colegiales que se ve junto
    a la valla al abrir el juego en Tokio no echa a andar: su tramo no tiene
    camino de fila enlazable sin velo (`linkRun` −1 en 13 de 13 cargas), así
    que espera y se mueve en el sitio — es consecuencia del velo, no un
    fallo. Y un niño que espera y cuyo paso forzado nunca encuentra sitio lo
    intenta en cada momento y no hace otra cosa (hasta 21,6 s sin moverse en
    un caso con otra semilla; en `eb38a2b`, 18,8 s).
- **Nadie se dibuja encima de nadie** (sexta vuelta, 12-10, `917c411`;
  `docs/rc/rc-0.2.4/personajes-2d-vuelta6.json`). La medida final sobre
  `2413d75` encontró gente superpuesta en la calle: pares a menos de 0,4 u
  durante 5 s o más, 123 en 30 casos de 60 s, contra 11 en lo publicado (el
  escéptico de la vuelta, al volver a medir ese árbol en su tanda, 107). La
  causa era una sola: las paradas que añadió la vida no miraban si allí ya
  había alguien, y el desvío para dejar pasar se sumaba a un apartado ya
  hecho. Ahora un caminante sigue al de delante a `followGap` (0,9 u) y
  guarda su lado para adelantar; no se para a menos de `stopRoom` (0,9 u) de
  otro; `asideOf` es apartado más desvío, y el desvío se pliega en el
  apartado cuando hay un niño cerca; un camino de menos de `narrowRun` (6
  plazas, 15 u) sin lado libre no se pasea, se está de pie en él; un grupo no
  nace en un camino más corto que el grupo más `groupWalk` (2 plazas, 5 u); y
  el ciclo de andar
  cuenta también lo andado de lado. La compañía se busca por plaza en
  fotogramas alternos (`passBy`, `passByAgain`), sin crear nada por
  fotograma. Medido por el escéptico en el navegador (10 casos × 3 cargas,
  copia de la rama contra `2413d75`): 4 pares frente a 107, como mucho 1 por
  caso; arranque de Tokio 0 en cuatro cargas frente a 6–9.
- **El plan cuesta un quinto menos con las mismas respuestas** (sexta
  vuelta, `852f05e`). `buildMs.street` 295,9 → 233,2 ms de mediana (−19,8 %,
  gana en 8 de 8 parejas alternas); lo publicado, 109,6 ms: el objetivo de
  200 ms NO se alcanzó y quedan unos 125 ms sobre lo publicado (el velo, con
  625.000 sondas, y las comprobaciones de suelo y sólido). El plan es
  idéntico en 30 campos y 12 configuraciones, y la rejilla contesta igual en
  1.020.000 consultas sembradas. **El plan tal como lo calculaba `2413d75`
  queda congelado en `test/support/streetPlanReference.ts`**: una optimización lo
  deja idéntico; un cambio deliberado del plan regenera ese fichero.
- **Remate** (séptima vuelta, 12-10, `61b47a6`;
  `docs/rc/rc-0.2.4/personajes-2d-remate.json`). Lo que dejaron los
  escépticos de la sexta:
  - *Dos retenidos por la misma fila no comparten punto.* Un lado que ya
    ocupa otro adulto apartado a menos de `followGap` no cuenta como libre
    (`sideTaken`), y quien avanza apartado espera un cuerpo detrás del que
    está parado en su lado (`keptAhead`).
  - *El adulto apartado espera de pie*, con el balanceo del sombreador, y no
    clavado a media zancada ni alternando perfiles.
  - *Un grupo de adultos estirado por su camino* (le queda por andar menos
    de `groupWalk`) se separa en vez de girar como uno; un seguidor que
    avanzaría menos de una décima de su paso se queda parado.
  - *El colegial del andén conserva la ropa hasta las 20:00* (`schoolLate`),
    como en la calle, y a la vista solo cambia con el ojo quieto. Llegando
    no cambia nunca a la vista.
  - *El plan suelta la rejilla.* `planStreetSpots` deja
    `ObstacleGrid.asked = null` antes de volver: en el build de producción
    ese estático era lo único que la retenía (búferes tras GC 39,9 → 25,1
    MiB, −14,8 MiB). En dev la sigue teniendo `Passengers.occluder`, a
    propósito, para el medidor por rayo.
  - *Medido por el escéptico en la misma tanda intercalada* (30 casos por
    árbol, rama contra `852f05e`): pares a menos de 0,4 u ≥ 5 s, 3 frente a
    15, ninguno de «dos retenidos por la misma fila» (base: 6); caminantes
    que no avanzan, 2 frente a 6; máximo congelado a la vista 0,6 s; gente
    vista a las 13:00 entre −7,7 % y +10,9 % en las seis estaciones con
    gente. Con vida apagada y con solo niños, las trazas de búferes son
    idénticas byte a byte a `852f05e` (288 + 288 recorridos). 17 de 18
    mutantes mueren.
  - *Aviso de método.* El mismo árbol (`852f05e`) dio 4 pares en una tanda y
    15 en otra: con tres cargas por caso la varianza entre tandas es grande.
    Las superposiciones se comparan SIEMPRE dentro de una misma tanda
    intercalada, nunca contra la cifra de otro día.
  - *Lo que NO se arregló, declarado.* En Nara quedan caminantes encerrados
    entre el final de su camino y una fila de niños que descansa; el mutante
    del último cubo de `nearAt` sobrevive (el plan da lo mismo con él, pero
    la equivalencia no está demostrada); y en Tokio a las 8:00 se ve algo menos
    de gente que en `2413d75` (32,2 frente a 36,0 por muestra en el
    navegador en la sexta vuelta, −10,5 %; en node 71,0 frente a 74,0,
    −3,9 %) — el precio de `groupWalk` y `narrowRun`, que no se revierten
    porque devuelven los solapes (el remate no lo empeora: +0,7 % contra
    `852f05e`).
- **Medida final** (12-11, sobre `61b47a6` contra lo publicado `3e39ec6`;
  `docs/rc/rc-0.2.4/personajes-2d-final-{calle,partida,coste}.json`, calle y
  coste con su verificador dentro; el informe es
  `docs/panel-equipo/informe-personajes-2d.md`). Los tres medidores: «se
  puede publicar con lo declarado».
  - Gente encima de gente (pares a < 0,4 u ≥ 5 s acumulados, misma tanda):
    2 frente a 11 de lo publicado en 30 casos (0 frente a 4 con 5 s
    seguidos); el verificador, parado y por píxeles, 0 frente a 19 en 18
    casos; la partida, 8 frente a 15 en 40 casos, **los 8 en Nara**, donde lo
    publicado no tiene a nadie. Arranque de Tokio: 0 en 6 cargas frente a
    3–4 por carga.
  - Lo que queda en la calle está casi todo en Nara: caminantes que van y
    vienen en un tramo corto (2 de 30 casos, los dos en Nara; 7 en 40 casos
    en la partida, 6 en Nara y 1 en Takayama) y esos pares. Es el
    confinamiento entre el final de un camino y una fila de niños en reposo.
    Vida y superposiciones solo se midieron en cinco estaciones y a las 8:00
    y las 13:00.
  - GPU: ninguna diferencia supera el ruido en mediodía, noche, llegada con
    la calle llena ni con la cámara de andén (medianas de −0,12 a +1,1 %; la
    llegada del medidor, con sus 12 poses y sin quitar ninguna, −1,53 %).
  - CPU: `Passengers.update` 10,65 → 25,17 µs por frame de media de nueve
    poses (medidor), y ≈ ×3 en poses de ciudad (10,09 → 29,13 µs; verificador,
    cuatro poses); picos sueltos de hasta 0,86 ms. El frame entero del arnés, +0,73 % (dentro del ruido).
    Un 13 % más que `2413d75`: el precio de las guardas.
  - Arranque: `buildMs.street` 110,3 → 232,3 ms (unos +120 ms; +8 % sobre la
    construcción del mundo entero). El plan, 32,4 → 143,8 ms. Con vida y
    niños apagados, 104,3 ms. El objetivo de 200 ms no se cumplió.
  - Memoria en producción: +0,19 MiB de typed arrays; la rejilla no queda
    retenida.
  - Lo declarado, entero y numerado (D1–D20), está en el §6 del informe: no
    se repite aquí.
  - **Panel de aceptación (2026-12-11): 7 de 7 con un 8, sin bloqueos**
    (`docs/panel-equipo/aceptacion-personajes-2d.md`). Tres peticiones
    cumplidas y una en parte: el contraste ciudad/rural se nota poco a simple
    vista. Dos deudas de código que dejó: con `?street=off` nadie suelta
    `ObstacleGrid.asked` (15 MiB; falta una línea en `Game` tras colgar los
    袖看板), y los bucles O(n²) del paso de la calle con colegiales
    (`makeWay`, `sideTaken`, `keptAhead`, `holdOver`). Y una de audio: el
    rumor de calle sigue la urbanidad de la zona, no `streetBustle`.
  - **Dos trampas del método que encontraron los verificadores.** La sonda
    de rayo de «gorra» a 0,94·h apunta al aire: la silueta de un colegial
    termina a 0,728·h, así que «solo gorra por rayo» da falsos positivos
    sistemáticos y se decide por píxeles (25 de 26 recortes eran el niño casi
    entero). Y la etiqueta de commit de un servidor de desarrollo se calcula
    al arrancar: los dos servidores decían `eb38a2b` con otro código servido.
    `vite.config.ts` ya pregunta al árbol que sirve, pero un dev abierto
    durante un commit conserva la etiqueta vieja hasta que se reinicia, y una
    copia sin `.git` metida dentro de otro repositorio sigue heredando el
    commit de ese repositorio.

### 23.1 Después de la aceptación: vueltas 10–12 (2026-12-11)

El panel dejó deudas de código. Tres vueltas de corrección, cada pista con su
ingeniero y un escéptico que intenta romperla; registros enteros en
`docs/rc/rc-0.2.4/personajes-2d-vuelta10-plan.json`, `-vuelta11.json` y
`-vuelta12.json`. Lo que entró y lo que no:

- **El plan (vuelta 10, `c27d66c` y `029219f`). Entró.** Con `?street=off`
  la rejilla ya no queda retenida: `ObstacleGrid.asked` solo se apunta dentro
  de la ventana `ObstacleGrid.listen` de `planStreetSpots` (en dev, 135 188
  cajas y 14,75 MiB menos; en producción los typed arrays bajan de 37,97 a
  23,22 MiB con `street=off` y no cambian por defecto). La batería bajó de
  54–57 s a 28–32 s en reposo: los cuatro barridos largos de la calle son una medida y
  viven en `scripts/measure/npcSweeps.ts`. **No se consiguió** bajar la
  construcción del plan (225–236 ms antes y después: no hay un punto caliente
  único; habría que tocar el velo o el tamaño de celda, que son contrato).
- **Los picos (vueltas 11 y 12, hasta `9c7923e`). Entró.** La hipótesis del
  panel —bucles O(n²)— era falsa: quitar lo cuadrático no movió los picos.
  Con las trazas de V8 leídas por pty se encontró la causa de la peor racha:
  una **tormenta de desoptimización**. `urbanity`, `bustle` y `night` del
  marco de la calle habían sido siempre enteros; su primera fracción, al
  entrar el ojo en un distrito de bullicio 0,9 (fotograma 2543 de la llegada
  a Nagoya), reescribía el mapa del objeto y ~35 funciones perdían su código
  optimizado a la vez. Lo mismo ocurría en el primer túnel (33 funciones), al
  anochecer (38) y con la sombra del sol (8). `doubleFields()` hace que esos
  campos nazcan double (regla 14 de AGENTS.md); los valores son exactamente
  los mismos. Medido por el integrador y repetido por el verificador: líneas
  de desoptimización en los fotogramas 2530–2560 de **127–138 a 13–15**
  (n = 4 + 4, sin solaparse) y fotogramas de más de 300 µs en esa ventana de
  21–29 a 5–18. La cifra depende de qué se cuente: el juez de rendimiento de
  la ronda 2, con solo bailouts y marcados en los fotogramas 2400–2700,
  obtuvo 70 y 69 → 10 y 13. Y queda un resto: un bailout «not a Smi» por
  recorrido en el fotograma ≈ 2542, con 5 líneas «dependent prototype chain
  changed» (algún campo entero sigue recibiendo ahí su primera fracción). Además el HUD ya no construye su objeto ni reescribe el reloj
  cada fotograma (el reloj, una vez por minuto de juego).
  Lo que **no** cambia, y hay que decirlo: la media de `Passengers.update`
  (25,2 → 25,0 µs en 9 poses), el máximo de la conducción, el fotograma
  entero y los bytes por fotograma. Los scavenges no causan los picos
  (coinciden con un pico tanto como con un fotograma cualquiera) y entre el
  51 % y el 64 % de los picos no tiene ningún evento de V8 detrás. Todo esto
  es Chrome: en el iPhone (JavaScriptCore) está sin demostrar.
  Identidad: trazas de búferes idénticas byte a byte a `029219f` en las tres
  opciones (288 recorridos × 2400 fotogramas cada una), plan idéntico en 12
  configuraciones, `checkWorld` idéntico en las cuatro estaciones del año,
  HUD idéntico en 360 de 360 muestras de una conducción de 180 s.
  **Sin hacer**: el literal `PassengerContext` de `Game.step` y el de
  `cab.update` (un racimo de 5 funciones al anochecer, 8 con nieve) siguen
  siendo literales por fotograma —los fijan tres tests por su texto—, y el
  frame asigna 117–133 KB, de los que ~80 % son de three.js r185 por dentro
  (cachés de uniforms ~44 KB; el pase de sombra ~25 KB): no es patrón nuestro
  salvo, quizá, un `customDepthMaterial` compartido, que es un cambio de
  material y no se hizo.
- **La calle de Nara (vueltas 10, 11 y 12, rama `rc/npc-v12-calle`). NO está
  en este árbol.** Ver el §10 del informe
  (`docs/panel-equipo/informe-personajes-2d.md`).
- **La mirada a ciegas sobre esa rama** (14 escenas con los mismos dados,
  cinco jueces): 63 de 70 votos, «no veo diferencia». Ni los quietos de más
  ni la mejora se ven. Lo que los jueces sí vieron, en los dos lados, es
  otra cosa: los corros de colegiales de Nara yendo y viniendo y tapándose,
  y una persona que parece otra al girarse. Informe §10.4 y
  `docs/panel-equipo/ciego-calle-nara/`. **Para sacar los dos lados con los
  mismos dados no basta sembrar `Math.random`**: los UUID de three lo
  consumen en momentos que dependen de la carga; hay que desviarlos a otro
  flujo, congelar `requestAnimationFrame` y volver a sembrar justo antes de
  la pose (con eso, la gente sale idéntica en 121 de 121 fotogramas entre
  dos cargas del mismo árbol).
- **Vuelta 13: la rama de la calle de Nara está ARCHIVADA**
  (`rc/npc-v13-calle`, `2ad0c55`; no se integra). Cuatro escépticos
  seguidos encontraron cada uno un mecanismo nuevo —el último, dos
  caminantes uno encima de otro 22 s seguidos en Takayama, que lo publicado
  no tiene— y lo que arregla no lo ve nadie. De lo que los jueces sí vieron
  en lo publicado (informe §10.5, `docs/panel-equipo/vuelta-13/`): la
  persona que «parece otra» al girarse es **dibujo** (de frente el pelo es
  una cúpula hasta los ojos en todas las filas adultas, y el perfil no
  pinta el cuello), no un relevo; el adulto «pegado» a los niños de Tokio y
  la pareja «encimada» de Nara son **escorzo** (5,8 u y 1,5 u en el mundo);
  los corros de Nara son la vida de la espera (`mill`) en un tramo donde
  cada paso va hacia un amigo; y en Takayama hay un fallo de verdad: quien
  se para donde no hay lado libre no mira si viene alguien, y lo
  atraviesan. **Antes de llamar fallo a dos figuras juntas en una captura,
  mide su distancia en el mundo**: tres de las cinco cosas eran la cámara.
- **Vuelta 14: quien se para mira si viene alguien (`comingThrough`).**
  Un adulto que anda solo no se para un momento en un tramo donde el plan
  no dejó lado libre (`asideAt(run, pos) === 0`) si otro adulto, pareja o
  grupo que anda por su camino —por detrás o de frente— llegaría hasta él
  antes de que acabe la parada **más larga** posible más un cuerpo
  (en plazas: `speed[j] × max(pauseRural[1], pauseUrban[1]) + followGap / pitch`); sigue andando y
  lo reintenta al segundo. Con eso las parejas de adultos a menos de 0,4 u
  durante 5 s o más acumulados por esa causa pasan a **0** en las seis
  configuraciones rurales medidas (Takayama 14 → 0, Kanazawa 20 → 0, Nara
  8:00 23 → 0, de 300 casos; repetido con siete juegos de semillas), y
  Tokio y Nagoya con la cabina parada quedan idénticos. **Precio**: en lo
  rural se ve pararse a un 15–20 % menos de gente, una parada puede
  posponerse hasta ~59 s y los cruces momentáneos suben un 11–25 %; en
  Nagoya, con el tren en marcha o a otras horas, se pierde un 10 % de
  paradas a la vista. El compás no cambia (la parada mediana sigue en unos
  3,5 s y entre dos paradas pasan unos 13 s); lo que crece es la cola:
  entre el 18 % y el 29 % de los caminantes rurales que aparecen en cuadro
  tienen un tramo de 30 s o más sin parar, no necesariamente todo a la
  vista (en lo publicado, entre el 4 % y el 10 %; Takayama, Kōyasan y
  Yoshino a las 13:00 con la cabina parada, semillas 7001–7150, n = 150).
  Con el tren a 40 km/h en Takayama siguen
  apareciendo, como en lo publicado, unos pocos casos junto al extremo
  del camino 1018 (1–5 de 300 según el juego de semillas, en los dos
  árboles): un caminante atascado sobre un plantado del plan, hasta 15 s
  seguidos uno dentro de otro y casi 19 s en pantalla. Es un defecto
  anterior a este cambio, cuya frecuencia, con las muestras que hay, no se
  distingue entre los dos árboles. La ventana es la más larga **a
  propósito**: la
  «exacta» (la parada ya sorteada) recupera paradas, pero no cumplió su
  regla de adopción —con un juego de semillas vuelve una pareja ≥ 5 s—.
  Los niños no cuentan: una fila que llega a uno parado es de `makeWay`.
  Cada término tiene su caso sembrado en `test/streetOverlap.test.ts` (17
  mutantes mueren). A ciegas (14 escenas, seis jueces), en lo rural 15
  votos por el arreglo, 2 por lo publicado y 37 «no veo diferencia»; en
  las tres escenas idénticas de control, 18 de 18 «no veo diferencia». Se
  ve en la zona de la calle ampliada, **no a simple vista en un teléfono**
  (a 844×390, a los 110–150 u donde ocurre, un adulto mide 9–17 px de
  lienzo). El único freno es `?npclife=off`, que apaga toda la vida de la
  calle y en una PWA instalada no llega (la URL no se pasa); retirarlo es
  revertir un commit. **Panel, ronda 3: siete de siete con un 8**
  (`docs/panel-equipo/aceptacion-parada-ronda3.md`).
  **Los corros de Nara se quedan como están**: la rama que quitaba los
  pasos «hacia un amigo» (`rc/npc-v14-corros`) está archivada — los pasos
  a un lado ocupan su sitio y, por píxeles, los niños se tapan igual o
  más. Informe §10.6–§10.8, `docs/panel-equipo/vuelta-14/`.
- **Vuelta 15: el caminante atascado al final del camino 1018. NO está
  integrado; nada cambia.** El defecto es de lo publicado: un adulto solo
  llega al final de su camino con una fila de colegiales de frente que
  giró hace menos de `SCHOOL.turnAgain`; la fila se queda delante, `noRoom`
  gira al caminante y el final lo devuelve, y se le ve girarse sobre un
  punto (3,6–16,6 s seguidos en las réplicas medidas). El camino 1018 está
  **entre Kanazawa y Takayama**: su extremo queda a 75 u de la cabina
  parada en Kanazawa y a unas 129 u del centro de Takayama; es el mismo
  que las réplicas de node llamaban «Takayama 13:00 a 40 km/h». Se
  probaron tres ramas que hacían **girar a la fila** ante el caminante
  encerrado (`rc/npc-v15-extremo`, `rc/npc-v15b`, `rc/npc-v15c`); las tres
  están archivadas. La segunda cumplió su regla en tasas (episodios de
  atasco a la vista ≥ 2 s seguidos 234 → 78 en cuatro barridos; el caso del
  1018, a 0) y **perdió la mirada a ciegas** en ocho escenas buscadas por
  el hecho, llegando a Kanazawa a las 13:00: 8 votos contra 28, 2 escenas
  contra 5. La razón que más se repite: tras girar, la fila anda hacia los
  adultos que venían detrás y se mete entre ellos; en lo publicado espera
  junto al poste. Por distancia en el mundo el candidato tenía menos gente
  encimada: las métricas de encimado no ven una fila andando entre
  adultos. Lo que se juzgó peor es esa forma de girar; que la salida sea
  tocar al caminante y no a la fila es una hipótesis sin probar. Quien
  vuelva mira a ciegas antes de medir. Informe §10.9,
  `docs/panel-equipo/vuelta-15/`.
- **El panel, ronda 2** (siete de siete, un 9 y seis 8) juzgó este árbol
  contra lo publicado antes de publicarlo: nada cambia para el jugador
  (52 de 52 imágenes idénticas píxel a píxel con los dados sembrados; una
  conducción de 11 480 fotogramas sin una diferencia en el HUD). Acta:
  `docs/panel-equipo/aceptacion-optimizacion-ronda2.md`. De ahí salió un
  arreglo de test: «llegando, como mucho medio paso»
  (`test/platformLife.test.ts`) esperaba un suceso de dados sin sembrarlos y
  fallaba 1 de cada 200 veces — dentro de una batería que el despliegue
  ejecuta antes de construir. Va sembrado (0 de 200) y sigue fallando si se
  quita el medio paso de `decide()`. **Un test que espera a que algo ocurra
  por azar se siembra.**
  Una nota del mismo panel, para quien pase por ahí: `f.bustle = ctx.bustle`
  en `Passengers.updateStreet` escribe `undefined` si un llamador no pasa el
  bullicio, y eso cambiaría el mapa que `doubleFields` protege. El juego
  siempre lo pasa (`Game.step`); solo un test o un arnés puede no hacerlo.

**Cómo se mira.** El arnés de captura teletransporta y congela el reloj; la
vida solo existe con el tiempo corriendo (`__advance`) y una llegada real
necesita la física del tren. «Se ve» se mide por rayo desde el ojo contra la
rejilla de obstáculos, no con `data-npc → calle.aLaVista`. El informe de dev
`data-npc` (≤ 1 Hz) separa balanceo, vida y «moviéndose».

## 24. Vuelta 16 (2026-12-12): fallos fuera de la calle

Nada gráfico y ningún fusible nuevo: son correcciones. Acta completa, con lo
que devolvió cada agente, en `docs/panel-equipo/vuelta-16/`.

| Qué | Dónde vive | Qué lo prueba |
|---|---|---|
| Consejo de carril mojado/nevado **por estación de destino** (65/55 de techo; Shirakawa-go 45/35) | `railAdvisoryKmh` en `Train.ts`; `Game.syncRailAdvisory` lo pide por evento y lo guarda | `test/railAdvisory.test.ts` (30 estaciones × mojado/nieve × dt 1/60 y 1/30, y el orden de eventos del que depende `Game`) |
| La melodía de estación sobrevive a una pausa durante el carillón de apertura | `melodyStartsAfterChime` en `pauseAudio.ts` | `test/pauseAudio.test.ts`; la mitad del motor, en `test/audioEngine.test.ts` |
| El fotograma que pausó desde dentro no levanta su propia pausa de audio (fin de sonda) | `frameDrivesAmbient` en `pauseAudio.ts`, usado en `Game.step` | `test/audioEngine.test.ts`, «the frame that paused from inside itself…» |
| El juego retenido mientras Pausa **o** la hoja de estaciones estén abiertas | `pauseHold.ts`, `UI.holdGame` | `test/pauseHold.test.ts` |
| Los avisos del cascarón en el idioma de la interfaz con una lista de idiomas | `resolveBootLocale` + `deviceLanguages` en `boot/messages.ts` | `test/boot.test.ts` |
| Ningún anuncio se programa con el reloj de audio `interrupted` (iOS) | `AudioEngine.playAnnouncement` | dos tests en `test/audioEngine.test.ts` |

Sin tocar, por ser decisión de Rubén (acta §4): el ritmo de llegada de
viajeros (`PEAK_ARRIVALS`: hoy el tren va 320/320 desde la segunda vuelta;
`scripts/measure/passengerFlow.ts` da la tabla por ritmo), la cola que sube
entera con el tren lleno y el cielo de la sonda gráfica. Aplazado a su
ronda: `cache: 'reload'` en la precarga del service worker.

## 25. Vuelta 17 (2026-12-12): segunda caza, y un arreglo retirado

Nada gráfico y ningún fusible nuevo. Acta completa en
`docs/panel-equipo/vuelta-17/`.

| Qué | Dónde vive | Qué lo prueba |
|---|---|---|
| Los ficheros de nombre fijo y el manifest se precargan revalidando (`cache: 'no-cache'`); los bundles con hash, no | `src/sw-template.js`; lista `CONTENT_NAMED` horneada por `swGeneration` en `vite.config.ts` | `test/serviceWorker.test.ts` (caché HTTP falsa), `test/buildFlavours.test.ts`; y navegando de verdad, ocho casos (acta §2) |
| Detrás de Atmósfera las teclas de conducción conducen y no pulsan el botón enfocado | `routeDriveKey` en `src/ui/pauseHold.ts`; `UI.onModalKey` y su keyup en captura | `test/dialogKeys.test.ts` |
| La Pausa abierta por código cierra la hoja del HUD y Atmósfera que tuviera debajo; la hoja abierta desde la Pausa se queda | `UI.openPauseMenu`, `removeDialog` en `pauseHold.ts` | `test/pauseHold.test.ts` |
| Una sonda se cancela si el jugador cambia hora, estación del año, clima o cámara | `Game.byPlayer`, `src/game/probeGuard.ts`; clave de tester `probe.cancelled.scene` | `test/probeGuard.test.ts` |
| La racha se borra del HUD al saltarse una estación aunque la penalización sea 0 | `src/game/skipScore.ts`, `Game.onMissed` | `test/skipScore.test.ts` |
| El botón de freno de emergencia responde a Enter (click sin puntero) | `src/ui/ebrakeActivation.ts`, `Controls.bindEmergency` | `test/ebrakeActivation.test.ts` |
| Las notas de la tira de la línea se borran al empezar vuelta | `src/game/lapResults.ts`, `UI.clearStationResults` | `test/lapResults.test.ts` |

La primera fila cierra lo aplazado en §24, con `no-cache` en vez del
`reload` que se anunciaba allí: revalidar (un 304 sin cuerpo si no cambió)
es más barato que volver a bajar las dieciocho locuciones en cada
actualización.

**Retirado tras jugarlo**: que la píldora «parada actual» nombrase el andén
donde está el tren. Pasó tests, revisión y mutantes y en el juego real
contradecía a la pantalla de la cabina y al chip de carril, y en apaisado
quitaba del HUD el nombre de la estación (acta §4; parche y capturas
guardados). Es decisión de Rubén, junto con los avisos de puntuación sin
cifra. El salto de estación queda reservado al servidor de desarrollo (acta §5).
