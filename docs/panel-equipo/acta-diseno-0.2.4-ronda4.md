# ACTA · Cuarta reunión de diseño de la release candidate 0.2.4 — «que se vea a la primera mirada»

Fecha: 2026-12-01. Propuestas de los siete perfiles → acta candidata (Sam Okafor) → votación → arbitraje de condiciones → ratificación. Respuestas completas en `acta-diseno-0.2.4-ronda4.json`. Material de la reunión (números de la sesión a ciegas 6, lo que los jueces dijeron que falta, las propuestas del panel de aceptación y los prototipos del integrador): `aceptacion-tanda2.md` y `reunion4-material/`.

**Resultado: los cinco paquetes aprobados 7 de 7, sin vetos, y el acta final ratificada 7 de 7.** Encuadre: opción del jugador, con la vista clásica por defecto, 7 de 7.

## Las reglas de esta reunión

1. **La primera puerta de cada paquete es que se vea.** Cada paquete declara qué poses de las trece de la prueba cambia a la primera mirada, y entra solo si una mirada independiente le da ≥ 13 (con el build de hoy en 10) en cada pose que reclama, y reclama al menos cuatro.
2. **Una condición solo es admisible si protege de un daño concreto**: lectura ferroviaria (como suelo para la vía, el andén, el 駅名標 y los carteles, nunca como techo para lo demás), accesibilidad, presupuesto, determinismo/fusible/vetos vigentes, o acabado. Las condiciones de neutralidad («energía neutra», «igualar el valor», «±N % de luma») no se admiten salvo reformuladas como uno de esos daños con su umbral.
3. **Los vetos propios se pueden levantar** si los siete lo firman, diciendo qué daño evitaban y cómo se evita ahora.
4. **El encuadre**: se implementa entero, detrás de un fusible y como opción del jugador en Pausa, con la vista de hoy por defecto; Rubén decide cuál es el defecto.
5. Una sola tanda, en paralelo, sin ficheros compartidos entre paquetes.

Por qué estas reglas: la tanda anterior (D2 y D3) se condicionó hasta la neutralidad y midió ×1,2. Está contado en `informe-integracion-tanda2.md` §4.

## Diagnóstico

ACTA FINAL de la cuarta reunión de diseño de 0.2.4. Arbitra Sam Okafor (producción). Los siete votaron a favor de los cinco paquetes, todos con el mismo mecanismo de encuadre. Rubén no ha visto este texto y ninguna línea vale como firma suya.

Dónde estamos: la sesión a ciegas 6 da ×2,2 (mediana 22) y esta tanda sola da ×1,2. Los bloqueos de Aiko y Lena eran que la tanda no se ve. La causa está escrita en el informe de integración: la suma de condiciones de neutralidad. Esta acta aplica la regla 2 con rigor. Toda condición que sobrevive protege uno de los cinco daños con un umbral, y donde dos votos se contradecían se eligió el umbral menos restrictivo que aún evita el daño.

Lo que cambió respecto del acta candidata después de leer el código. Son seis correcciones de realizabilidad; ninguna recorta lo que se ve.
1. D4-5 NO toca Game.ts.
   - El plano del suelo tiene vértices cada ~146 u (GROUND_SEGS 96 sobre 14000 u, Game.ts:1933), así que un atributo `aTerrRail` por vértice no puede cortar a 9 u.
   - La franja cercana es la cinta del terraplén, que ya lleva la distancia lateral exacta por fragmento: `vTerrLat` (terrainMaterial.ts:330).
   - El fundido lejano sale de `length(vViewPosition)`.
   - El agua del 田んぼ se tiñe con el `fogColor` que three ya declara en el fragmento. Está en espacio de salida y se pasa a lineal en el sombreador, sin uniform nuevo.
   - La estación del año entra por un uniform que se actualiza dentro de `setTerrainSeason`, que ya vive en terrainMaterial.ts.
2. Al quedar libre, Game.ts pasa a D4-1, solo en dos puntos:
   - un listener de cambio de vista que llama a `applyProjection(true)`, sin `renderer.setSize` (condición de Marco: ni memoria ni programas);
   - la cabecera del PerfLog en Game.ts:1024, donde el propio código dice que `frame` es un literal «hasta que el paquete que añada un segundo lo sustituya» (condición de Sam).
3. El estado de la vista no vive en framing.ts, que es puro y se prueba en node. Va en un fichero nuevo, `src/game/cabView.ts`, con el patrón de quality.ts.
4. D4-3 no puede elegir la familia por `modelMatrix`: las torres de Fukuoka y Nagoya son BAKED y comparten una sola matriz. La elige por `vFacadeSeed`, que ya existe como `flat` en las dos variantes (facadeShader.ts:322/334), así que no añade ningún hash por fragmento.
5. El canal de energía nocturna es rojo − azul del color de instancia (cityFabric.ts:200; facadeShader.ts:601–606), y el marcador de tejido es r > b.
   - Con youth = 1,0 ese margen valdría 0 y los lotes youth dejarían de ser tejido. Se fija youth en 0,96 (Diego).
   - El refuerzo de kanban de D4-3 se decide con un uniform por material de distrito puesto desde City.ts, nunca con un umbral sobre fNight, que vale 1 en todas las torres grises (Diego y Sam).
6. El bajo y la torre de un lote tienen traslaciones distintas y sortearían familias distintas. Las familias se aplican solo a volúmenes de más de 2 plantas: el bajo conserva el muro de distrito de hoy, como un 商業ビル con base comercial (Aiko y Yui).

Cobertura de la corrida por defecto (clásica), magnitud mínima por paquete:
- tokyo-4x3: D4-2 14, D4-3 13 y D4-4 13.
- kamakura-4x3: D4-2 13, D4-3 13 y D4-4 13.
- fukuoka-4x3: D4-3 14 y D4-4 13.
- nagoya de día: D4-2 14 y D4-3 13.
- nagoya de noche: D4-2 13 y D4-3 13.
- dotonbori de noche: D4-2 15 y D4-3 14.
- CCTV: D4-2 14 y D4-4 13.
- takayama 4x3: D4-5 14.
- nara: D4-5 13.
- enoshima exterior: D4-5 13.
- kiyomizu exterior: D4-5 13.
- Sin reclamación a ≥ 13, y escrito: nishiki (12) y susukino (12, secundario de D4-3).
- En la corrida amplia, D4-1 añade las cuatro poses 4:3 a 14.

Ningún paquete comparte fichero con otro ni toca Trackside.ts ni streetLayout.ts. El libro de cuentas cierra en draws, triángulos, programas, texturas, cabina y pase de sombra. Lo único sin medir son los fragmentos en el teléfono.

## D4-1 · Vista de cabina «amplia»: opción del jugador en Pausa y fusible, con la clásica por defecto

*Propuesto por: Aiko Tanabe, Marco Ferretti, Yui Sakamoto, Diego Reyes, Haruto Endo, Lena Vogt, Sam Okafor.*

### Qué se ve

En 4:3, la cabecera baja de ~32 % a una cinta de ≤ 15 % (solo el labio del parasol). La luna pasa de ~41 % a ≥ 52 % de la altura, y todo lo construido se ve ~×1,25 más grande en lineal, sin un triángulo más.

Es un RECORTE: lente más cerrada más setViewOffset, sin inclinar. El ojo, WINDSCREEN, CAB_SIDE_WINDOW, CAB_FRAMING y el tren visto por fuera no se mueven.

En 16:10 la luna llega a ~55 %. En el teléfono apaisado con HUD gana algo menos, porque el solver ya cierra la lente.

Honestidad: en las seis poses de 800×370 framing.ts ya cierra a ~53°, así que la amplia apenas las mueve (10,5–11). La exterior y el CCTV son idénticas.

### Poses que reclama (magnitud mínima; el build de hoy vale 10)

- SOLO en la corrida «?canon&cabview=wide» (en la corrida por defecto, que es la clásica, D4-1 no cambia ninguna pose):
- tokyo-cab-day-4x3: ≥ 13 (estimado 14)
- fukuoka-cab-day-4x3: ≥ 13 (estimado 14)
- kamakura-cab-day-4x3: ≥ 13 (estimado 14)
- takayama-cab-day-4x3: ≥ 13 (estimado 14)
- No reclamadas: las seis de 800×370 (10,5–11); exterior y CCTV en 10 (idénticas).
- Fuera de la prueba: hud-apaisado-en-marcha a 844×390, 852×393 (safe-area 59/0/59/21) y 667×375; hojas de cabina de 30 estaciones en 4:3 y 16:10.

### Cómo se construye

FICHEROS EXCLUSIVOS:
- src/game/cabView.ts (nuevo) y test/cabView.test.ts (nuevo);
- src/game/framing.ts y test/framing.test.ts;
- src/game/CabInterior.ts (SOLO añadir un export derivado, sin geometría ni materiales);
- src/game/WindshieldFX.ts (solo si hace falta recortar windscreenNdc a [−1,1]);
- src/ui/UI.ts (solo la fila nueva del menú de Pausa) y la hoja de estilos de Pausa si sus estilos no viven en UI.ts;
- src/i18n/en.ts, ja.ts y es.ts (claves nuevas);
- src/game/PerfLog.ts y test/perfLog.test.ts;
- src/game/Game.ts, SOLO en dos puntos: el listener junto a los de resize (~línea 746) y la línea `frame:` del contexto del PerfLog (~línea 1024). D2-5 tiene 2 líneas en otra región; el integrador fusiona a mano.

1) CabInterior.ts. Exporta `CAB_INSTRUMENT_EXTENT`, en tangentes desde el ojo como CAB_FRAMING y derivado de las cotas del pupitre que ya existen (ninguna a ojo). Incluye:
- el borde inferior del bisel del 速度計 y del manómetro BC/MR;
- el extremo lateral exterior de los testigos 戸締/ATS/非常 con su leyenda;
- la caja del 次は/NEXT.

2) cabView.ts. Resuelve la vista al importar, con el patrón de quality.ts. Orden:
- `GFX.cabView` si vino por URL (origen 'url');
- si `?canon`, 'classic' (origen 'canon');
- si no, `readEnumPref('yamanote-cab-view', ['classic','wide'], 'classic')` de storage.ts (origen 'pref' o 'default').
Exporta:
- `getCabView()` y `getCabViewSource()`;
- `setCabView(v)`: guarda con writePref (salvo si la vista vino por URL, que no se guarda) y despacha `window.dispatchEvent(new Event('yamanote-cabview'))`.
Con `typeof window === 'undefined'` devuelve 'classic' para node.

3) framing.ts sigue siendo puro.
- `FramingInput` gana `view?: 'classic' | 'wide'`. Si falta, se toma `getCabView()`.
- En 'wide', modo 'cab' y aspecto ≤ 16:10, el encuadre se calcula en tangentes:
  - arriba = CAB_FRAMING.glassTop + 0,03;
  - abajo = la tangente más baja de CAB_INSTRUMENT_EXTENT − 0,03;
  - tanHalfY = máx((arriba − abajo)/2, (extremo del testigo 戸締 + 0,03)/aspect);
  - shiftY = −(arriba + abajo)/(2·tanHalfY), con tope `FRAMING.wideMaxShift` = 0,45.
- Por encima de 16:10 se aplica bestShift sobre los rects reales del HUD con clearCore 0,70, el suelo de 48° y la misma restricción de instrumentos. Se toma la solución más cerrada que cumpla las dos.
- En 'classic' TODO queda como hoy: clearCore 0,72, maxShift 0,3 y 68° hasta 16:10.
- Retrato, 'exterior' y 'platform' no cambian. `legacy` gana a todo.
- `FrameReport` gana `view`, `viewSource`, `instrumentsInFrame` (fracción mínima dentro del cuadro y libre de HUD de cada instrumento obligatorio) y `headerPct`. `moonOnScreenPct` ya existe. Todo llega a data-frame sin editar Game, por el `...r` de Game.ts:2512.

4) Game.ts.
- `window.addEventListener('yamanote-cabview', () => this.applyProjection(true))`. Re-mide el HUD y resuelve la lente; no llama a onResize ni a renderer.setSize.
- En el contexto del PerfLog, `frame` pasa a ser `${GFX.frame}` y se añaden `cabView: getCabView()` y `cabViewSource: getCabViewSource()`.

5) PerfLog.ts. `PerfHeader` gana `cabView` y `cabViewSource`, escritos SIEMPRE, también cuando valen el defecto. Un contexto sin ellos da 'n/d'.

6) UI.ts, en Pausa (también en el build de tienda, nunca detrás de ?tester):
- es: «Vista de cabina: clásica / amplia»;
- en: «Cab view: classic / wide»;
- ja: 「運転台視点：標準／ワイド」 (no クラシック).
Dos botones de ≥ 44×44 CSS px. El elegido se marca con texto o marca, no solo con color. Llaman a setCabView.

7) Tests.
- framing.test.ts:
  - instrumentos dentro y hudInCorePx = 0 en 640×480, 1280×800, 800×370, 667×375 (sin safe-area), y 844×390 y 852×393 con safe-area 59/0/59/21, en las dos vistas;
  - barrido de aspectos de 1,33 a 2,3 sin saltos de lente > 2° entre pasos de 0,01;
  - la lente amplia sale de CAB_INSTRUMENT_EXTENT (ninguna constante de FOV escrita a mano);
  - `legacy` devuelve 68/0.
- cabView.test.ts: orden URL > canon > pref > defecto, y la URL no se guarda.
- perfLog.test.ts: con la preferencia en wide y sin URL, la cabecera dice wide/pref.

FUSIBLE: `?cabview=classic|wide` → GfxFlags.cabView, por defecto 'classic', declarado en el commit 0 por el integrador.

NO SE TOCA: el ojo (EYE_Y 3,15, EYE_BEHIND_NOSE 0,7), WINDSCREEN, CAB_SIDE_WINDOW, TrainConsist.ts, CCTV_FOV ni la lente exterior.

### Presupuesto (topes duros)

- Draws, triángulos, texturas y programas: 0. Pase de sombra: 0.
- Cabina: data-cab0212 sin cambio (≤ 20 draws, ≤ 3.500 tri, ≤ 10 texturas, 0 luces).
- CPU por frame: 0 (solo al cambiar de tamaño o de vista).
- Tras 10 cambios seguidos de clásica a amplia y vuelta: renderer.info.programs.length, memory.geometries y memory.textures idénticos, 0 programas compilados y 0 llamadas a setSize.
- GPU de cabina a mediodía en escritorio, amplia frente a clásica, intercalado ×3: ≤ +6 %.
- Teléfono: las dos sondas del iPhone se corren también con cabview=wide antes de cualquier recomendación.

### Vetos y condiciones anteriores que levanta

Solo para la vista AMPLIA, la no-regresión «4:3 y 16:10 conservan FOV 68». Protegía de perder instrumentos y la referencia de parada; las dos pasan a ser condiciones medidas. En la clásica, que es el defecto, se conserva exacta. Lo que decidió Rubén (el ojo, la luna de una pieza, la lente del CCTV) no se toca.

### Condiciones (cada una protege un daño y dice cómo se mide)

- **[accesibilidad]** Instrumentos legibles en la amplia. El bisel entero del 速度計, el manómetro BC/MR, los testigos 戸締/ATS/非常 con su leyenda y el 次は/NEXT quedan cada uno ≥ 95 % dentro del cuadro, con ≥ 2 % de margen, y fuera de todo rect del HUD donde hoy lo están. Formatos: 640×480, 1280×800, 800×370, 667×375, y 844×390 y 852×393 con safe-area. El 時刻表, los mangos de las palancas y la parte alta de la cabecera pueden recortarse.
  - *Se mide:* `instrumentsInFrame` en data-frame y en test/framing.test.ts, más capturas del arnés con `?canon&cabview=wide`.
- **[accesibilidad]** El HUD no tapa la vía. hudInCorePx = 0 en el 70 % central de la luna, en las dos vistas, en 852×393, 844×390 y 667×375. El primer frame tras cambiar de vista ya lo cumple.
  - *Se mide:* data-frame leído justo después de setCabView, y test/framing.test.ts.
- **[accesibilidad]** La opción de Pausa se puede usar. En en, ja y es, a 667×375 y a 844×390:
- la fila y los dos botones no desbordan (scrollWidth ≤ clientWidth);
- cada botón mide ≥ 44×44 CSS px;
- está en el build de tienda;
- el estado elegido se distingue por algo más que el color.
  - *Se mide:* El DOM en el arnés, en los tres idiomas.
- **[lectura ferroviaria]** Señalización y parada dentro del cuadro.
- El agente del punto de parada queda entero dentro del cuadro y libre de HUD de 60 m a 3 m de la parada perfecta, en 4:3, 16:10, 844×390 y 852×393.
- El 駅名標 de la pose sigue dentro de la luna en tokyo y kamakura 4:3.
- Los carteles 500/250/100 y las luces y la barrera del 踏切 quedan enteros dentro de la luna y fuera del HUD desde 150 u hasta 15 u del objetivo.
- En los formatos donde la clásica de hoy no lo cumple, la amplia no acorta ese rango de distancias.
  - *Se mide:* El arnés en aproximación: 6 distancias × 4 formatos, con el rect proyectado del agente, del tablero, de los carteles y del 踏切.
- **[acabado]** Recorte de lluvia y nada sin modelar. El recorte de WindshieldFX coincide con windscreenNdc, recortado a [−1,1], a ±2 px. Ningún píxel de mundo aparece fuera de la luna y de las ventanillas.
  - *Se mide:* Captura con lluvia en 4:3 amplia, con la máscara de la luna proyectada.
- **[presupuesto]** Cambiar de vista no cuesta memoria ni programas. Tras 10 cambios seguidos de clásica a amplia y vuelta:
- programs.length y memory idénticos;
- 0 programas compilados;
- 0 setSize;
- data-cab0212 sin cambio.
GPU de cabina en la amplia ≤ +6 % (escritorio, intercalado ×3).
  - *Se mide:* renderer.info en el arnés, con un espía sobre setSize; data-cab0212.
- **[determinismo/fusible/veto]** Fusible, canon y no-regresión.
- `?cabview=` no se guarda y `?canon` ignora 'yamanote-cab-view'.
- `?frame=legacy` devuelve 68/0.
- La exterior y el CCTV quedan con diff de píxeles 0 entre classic y wide.
- __checkWorld sin cambio.
- El diff de CabInterior se limita a un export.
- La lente amplia sale de CAB_INSTRUMENT_EXTENT por test, nunca de una constante de FOV.
  - *Se mide:* Diff de píxeles en enoshima-exterior-day, kiyomizu-exterior-dusk y tokyo-platform-cctv; test/framing.test.ts, test/cabView.test.ts y gfxFlags.test.ts.
- **[determinismo/fusible/veto]** La vista EFECTIVA y su origen (url, pref, default o canon) viajan SIEMPRE en la cabecera del PerfLog y en data-frame. Cada corrida de la prueba a ciegas y cada sonda guarda ese campo junto a versión, commit y semilla, y el número del ntfy se rotula con él.
  - *Se mide:* test/perfLog.test.ts y lectura de data-frame en las dos corridas del arnés.

### Puertas que solo puede medir una persona (no bloquean)

- Sensación de velocidad con la lente más cerrada, en movimiento a 80 km/h. Además, que el sonido de juntas y rodadura no «corra más» que la imagen (Diego). Si no casa, se anota para la tanda siguiente; aquí no se toca el audio.
- Que el labio del parasol se lea como un marco oscuro y continuo, no como una raya (Yui).
- Rubén, en su teléfono, decide cuál es el defecto.

### Dependencias

Commit 0 del integrador (fusible `cabView` en gfxFlags.ts y en gfxFlags.test.ts). Se integra el ÚLTIMO, para que las capturas de los demás paquetes salgan con la clásica y sean comparables con hoy. En Game.ts convive con las 2 líneas de D2-5: el integrador fusiona a mano.

### Votos

- **Aiko Tanabe — Dirección creativa e inmersión** — a favor
- **Marco Ferretti** — a favor con condición — [presupuesto] (1) Cambiar la vista en Pausa no puede costar memoria ni programas. setCabView dispara 'resize' → onResize (Game.ts:3084), que puede llamar a renderer.setSize y reasignar los framebuffers MSAA. Tras 10 cambios classic↔wide seguidos: renderer.info.programs.length y renderer.info.memory (geometries/textures) idénticos al inicio, y 0 programas compilados. (2) La recomendación a Rubén de la amplia como defecto (la de +3 de Aiko) no sale en el ntfy como recomendación sin la sonda del iPhone con cabview=wide (nocturna y de mediodía). Antes de esa sonda se le da el número de la prueba a ciegas, no la recomendación. La amplia pasa ~12 % del cuadro de cabina unlit a mundo con el terreno y la fachada caros, justo en el teléfono, que es donde no hay medida. (3) El encuadre wide de 4:3/16:10 sale de CAB_INSTRUMENT_EXTENT por test, nunca de una constante de FOV escrita a mano.
- **Yui Sakamoto** — a favor
- **Diego Reyes** — a favor
- **Haruto Endo** — a favor con condición — [lectura ferroviaria] En la vista amplia, los carteles de aproximación 500/250/100 (lateral −7,5) y las luces y la barrera del 踏切 quedan enteros dentro de la luna proyectada y fuera de todo rect del HUD desde 150 u hasta 15 u antes del objetivo, en 4:3, 16:10 y 844×390/852×393 con safe-area. Es el mismo arnés de aproximación que ya mide el punto de parada (6 distancias × 3 formatos), con el rect proyectado del cartel y del 踏切 en lugar del del agente. Es un suelo para la señalización y no limita la lente: en 4:3 a ~56° el cartel a 7,5 u sale del cuadro a ~10,5 u, frente a ~8,3 u hoy.
- **Lena Vogt** — a favor con condición — [accesibilidad (instrumentos y HUD legibles en el teléfono real)] (1) A los cinco formatos del test se añade 667×375 sin safe-area (iPhone SE/8 apaisado, el teléfono más pequeño que seguimos soportando). Ahí, en las dos vistas: instrumentsInFrame ≥ 95 % con ≥ 2 % de margen y hudInCorePx = 0 en el 70 % central. Se mide en test/framing.test.ts y con una captura del arnés. (2) La opción de Pausa «Vista de cabina» es accesible en en, ja y es a 667×375 y a 844×390: el texto no se desborda (scrollWidth ≤ clientWidth en la fila y en los dos botones), cada botón mide ≥ 44×44 CSS px, está en el build de tienda (no detrás de ?tester) y el estado elegido se distingue por algo más que el color (marca o texto). Se mide con el DOM en el arnés, no a ojo. (3) Después de setCabView, el HUD se vuelve a medir antes de resolver la lente: el primer frame tras el cambio ya cumple hudInCorePx = 0. Se comprueba leyendo data-frame justo después de cambiar la opción. Ninguna de las tres reduce lo que enseña la vista amplia: solo exigen que se vea donde se juega.
- **Sam Okafor** — a favor con condición — [determinismo/fusible/veto (atribución de las sondas y del número que recibe Rubén)] La vista EFECTIVA de cabina viaja en el informe, salga de la URL o de la preferencia de Pausa. Hoy la cabecera del PerfLog (PerfLog.ts:195/214) solo apunta los fusibles de URL distintos del defecto. Una sonda corrida en la PWA instalada con «amplia» elegida en Pausa saldría como «configuración por defecto», y la escalera C2 y el ntfy atribuirían el coste o el número a la clásica. Lo que pido: (1) el PerfLog lleva `cabView=<classic|wide>` y su origen (`url|pref|default|canon`) SIEMPRE, también cuando vale el defecto; (2) data-frame expone la misma pareja; (3) cada corrida de la prueba a ciegas y cada sonda del iPhone guarda ese campo junto a versión, commit y semilla, y el número del ntfy se rotula con él. Medible: test de PerfLog (con la preferencia en wide y sin URL, la cabecera dice wide/pref), y lectura de data-frame en las dos corridas del arnés. No cambia nada de lo que se ve.

## D4-2 · Frente de calle alto y escalonado: bajos junto a la valla, torres detrás, pared en el flanco contrario y noche encendida

*Propuesto por: Aiko Tanabe, Marco Ferretti, Yui Sakamoto, Diego Reyes, Haruto Endo, Sam Okafor.*

### Qué se ve

Es el prototipo del frente de calle alto, hecho con reglas.

En urban y mid, cada lote de la fila 1 se parte en dos volúmenes:
- un bajo de 1–2 plantas con tienda (shopM y la banda de kanban que ya dibuja facadeShader) desde 9–10 u;
- la torre del lote detrás, a la distancia que le da orbitFront: 7–14 plantas en urban y 4–8 en mid.

En el flanco contrario al de la cámara exterior de arranque, la fila 1 es una pared continua de 4–8 plantas a 9–12 u. La fila 2 sube a 8–16 plantas en urban y 5–9 en mid.

De noche, el tejido fuera de youth pasa de energía 0,22 a 0,6. Dōtonbori se lee como un cañón encendido y Nagoya como una avenida con luz.

Kioto (FABRIC.historic) y los tramos quiet no cambian.

### Poses que reclama (magnitud mínima; el build de hoy vale 10)

- dotonbori-cab-night: ≥ 13 (estimado 15)
- tokyo-platform-cctv: ≥ 13 (estimado 14)
- nagoya-cab-day: ≥ 13 (estimado 14)
- tokyo-cab-day-4x3: ≥ 13 (estimado 14)
- nagoya-cab-night: ≥ 13
- kamakura-cab-day-4x3: ≥ 13
- No reclamadas: fukuoka 11 (tramo quiet en la pose); susukino 10 (borde de autor).
- Fuera de la prueba: hojas exterior y de cabina nocturna de 30 estaciones (Yokohama, Chūkagai, Ginza, Shinsekai, Sendai, Hiroshima, Kawasaki, Himeji).

### Cómo se construye

FICHEROS EXCLUSIVOS:
- src/game/cityFabricLayout.ts, src/game/cityFabric.ts y src/game/fabricContract.ts;
- src/game/cityFabricTypes.ts: el campo opcional `podium?: {front, depth, floors}` en FabricLot lo añade el INTEGRADOR en el commit 0, para que D4-4 y D2-5 compilen en paralelo; D4-2 solo lo rellena;
- test/cityFabric*.test.ts.
No toca facadeShader.ts, Scenery.ts, City.ts, Game.ts, Trackside.ts ni streetLayout.ts.

1) FABRIC.rows (cityFabricLayout.ts:103–118):
- urban 1: floors [7,14] (la torre);
- urban 2: [8,16];
- mid 1: [4,8];
- mid 2: [5,9];
- historic sin cambio.

2) FABRIC.podium = { floors: [1,2], depth: [5,8], inner: 9 }. En el bucle de lotes de fila 1 (cityFabricLayout.ts:~997), cada lote produce:
- su BAJO, con front = máx(podium.inner + yawAir + setback, orbitFront(bajoH) + yawAir);
- su TORRE, con front = orbitFront(floors·FLOOR_H) + yawAir + setback.
La órbita se cumple por construcción, sin bajar alturas. Entre las caras del bajo y de la torre hay ≥ 0,3 u.

3) Flanco de pared.
- Nuevo `ORBIT_VIEWS_START` = solo el yaw −(π − 0,55) (el EXT_DEFAULT_YAW de Game.ts:200), a pitch 0,42 y 0,95.
- En el lado que esa cámara NO mira por encima, la fila 1 es una torre de 4–8 plantas desde 9 u, sin bajo, comprobada con orbitBlocks contra ORBIT_VIEWS_START.
- El flanco espejo (−0,55) pasa a «medido y declarado», como hoy el pitch < 0,42.
- Si en tokyo o kamakura la pared cae al lado equivocado, se invierte por tramo con una constante.

4) El ritmo (heightWindow, heightsPerWindow, pairWindow) se mide sobre la torre.

5) cityFabric.ts.
- Una instancia más por lote en EL MISMO pool, con el mismo material de distrito, castShadow false y el mismo tagGroup.
- FABRIC_NIGHT_ENERGY: other 0,22 → 0,6 y youth 0,9 → 0,96 (NO 1,0: con split 0, r − b = 0 y el sombreador dejaría de reconocer el tejido; facadeShader.ts:604).
- El bajo y la torre del mismo lote llevan la misma energía y el mismo plano de valor (FABRIC_ROW_PLANE[1]).
- La codificación se documenta como CONTRATO en la cabecera de cityFabric.ts: media = shade de fila; r − b = 1 − energía, siempre ≥ 0,02 en el tejido; g frente a (r+b)/2 = plano de fila; torres grises con r = b. D4-3 y D4-4 la leen y no la cambian.

6) fabricContract.ts. Tope de lotes ≤ 6.000 y tope de triángulos, con enforce llamado por el builder y ejercido por el test.

FUSIBLE: `?fabrictall=off` → GfxFlags.fabricTall, por defecto true. Off devuelve las bandas, el plan y la energía de hoy, exactos. `?fabric=off` sigue quitándolo todo. worldReferences.ts lo re-captura SOLO el integrador al final.

### Presupuesto (topes duros)

- Draws: +0. Tolerancia de +1 en alguna pose si una esfera envolvente de zona crece; el arreglo es subdividir ese pool, nunca bajar alturas.
- Triángulos: delta MEDIDO de renderer.info.render.triangles en la peor de las 66 poses ≤ +6,5k. No es una estimación por frustum.
- Lotes ≤ 6.000. Texturas: 0. Programas: 0 (la cuenta de `__table()` igual).
- Pase de sombra: shadowDraws y shadowTriangles idénticos.
- CPU por frame: 0.
- GPU: p95 de escritorio en nagoya-cab-day y dotonbori-cab-night ≤ +15 % frente a `?fabrictall=off`, intercalado ×3. El veredicto lo dan las sondas del iPhone; si la nocturna suspende, el peldaño es fabrictall=off antes que cualquier fusible de cielo.

### Vetos y condiciones anteriores que levanta

(1) La franja de 7–15 u junto a la valla, para el bajo desde 9 u y la pared del flanco contrario. Evitaba tapar carteles, 駅名標, 踏切 y CCTV, e invadir el gálibo. Hoy lo evitan FABRIC_SIGHT, las carcasas, PLATFORM_GEOM y el volumen de estación con sus cámaras, sin relajar, más 2 u de aire a la valla.
(2) Las alturas del tejido del acta D2-2. Evitaban tapar la órbita y la monotonía: la órbita la cubre orbitFront en el flanco de arranque, y la monotonía las reglas de ritmo, que se mantienen.
(3) orbitFront garantizado en el flanco espejo: pasa a medido y declarado.
(4) La energía nocturna 0,22 fuera de youth y la «noche intacta ≤ +10 %». Eran neutralidad; se sustituyen por los umbrales de daño de abajo.
NO se levanta la sombra del tejido: el pase está a 19/20 draws y 64,4/70k.

### Condiciones (cada una protege un daño y dice cómo se mide)

- **[lectura ferroviaria]** Líneas de visión: 0 oclusiones en fabricSightLines() sobre fabricSightTargets(), con las alturas nuevas, el bajo y la pared. Objetivos: 30 estaciones desde 300 u, carteles de distancia, cada 踏切 desde 260 u y portales desde 150 u.
  - *Se mide:* Test de líneas de visión en node, en test/cityFabric*.test.ts.
- **[lectura ferroviaria]** SUELO del tablero, métrica ÚNICA, la misma que en D4-3 y D4-4. En cada pose de las trece y de la hoja de 30 donde se ven, de día y a las 22:00:
- la cara del 駅名標 y la de cada cartel de vía tienen un contraste de luminancia contra un anillo de su propio alto ≥ mín(2:1, el valor de hoy en esa pose);
- ningún emisor de kanban cae dentro del rect proyectado del tablero ampliado 1× por lado.
  - *Se mide:* El arnés, sobre el rect proyectado de cada tablero. El integrador lo mide una sola vez sobre el conjunto.
- **[lectura ferroviaria]** Gálibo, estación y paso a nivel:
- nada a menos de 9 u del eje ni al otro lado de la valla (7 u);
- 0 lotes en el footprint de 70 m ni en el volumen del CCTV (regla 4 de AGENTS);
- 0 en CROSSING_GAP_HALF + 30 u de aproximación a un 踏切 (nada que parezca una calle que cruza la vía).
  - *Se mide:* Test del plan en node, sobre el anillo entero.
- **[acabado]** El tren en la exterior. orbitBlocks = 0 contra ORBIT_VIEWS_START para cada caja, bajo y torre. En enoshima-exterior-day y kiyomizu-exterior-dusk el tren se ve entero. En el flanco espejo se publica cuántos lotes tapan (declarado, no bloquea).
  - *Se mide:* test/cityFabric*.test.ts y capturas del arnés.
- **[acabado]** Apoyo y patrón:
- 0 cajas con maxGroundStep > 1,2 u, con sink 0,5;
- ≥ 0,3 u entre las caras del bajo y de la torre (sin z-fight);
- plantas enteras (altura múltiplo de FLOOR_H);
- fabricRhythmFaults = {heights 0, pairs 0, sequences 0}.
  - *Se mide:* Test del plan en node.
- **[determinismo/fusible/veto]** Contrato del canal de energía. En el 100 % de las instancias del tejido, con fabrictall on y off: r − b ≥ 0,01, y youth ≤ 0,96. El bajo y la torre del mismo lote tienen la misma energía y el mismo plano. Ninguna instancia nueva cae en un valor que el sombreador lea como torre gris. Codificación documentada en cityFabric.ts.
  - *Se mide:* Test en node sobre el instanceColor real de los pools construidos.
- **[accesibilidad]** Noche legible. Nada parpadea (encendido estático). En nagoya-cab-night y dotonbori-cab-night, en escritorio y en la captura 844×390 con HUD y safe-area:
- el texto del HUD contra el fondo real detrás de su chip, y los instrumentos contra su fondo, ≥ 4,5:1 y no menos que hoy;
- ≤ 1 % de los píxeles de la luna con LOS TRES canales ≥ 250 (blanco quemado).
Se mide con D4-2 solo y en las cuatro combinaciones de fabrictall × facadefam. Si falla el chip, se arregla su fondo, nunca bajando el tejido. La luma de la luna a las 22:00 frente a la de las 13:00 se publica como dato y no bloquea.
  - *Se mide:* El arnés con `?canon` a 22:00 y a 13:00. Contraste en los rects de instrumentos y chips; recuento de min(R,G,B) ≥ 250 dentro de la máscara de la luna.
- **[presupuesto]** Los topes del presupuesto, en las 66 poses: draws +0 (+1 de tolerancia), triángulos dibujados ≤ +6,5k en la peor pose, programas iguales y pase de sombra idéntico.
  - *Se mide:* `__table()` y data-render-info en las 66 poses.
- **[determinismo/fusible/veto]** Ningún dado nuevo fuera del flujo 'city-fabric'. `?fabrictall=off` devuelve EXACTOS el estructural y el semántico de hoy. El semántico es idéntico con `?sectors=1/4/8`. El nuevo se re-captura en worldReferences.ts, y __checkWorld queda limpio en las cuatro estaciones.
  - *Se mide:* `?canon&checkWorld` con y sin el fusible; test de worldHash y gfxFlags.

### Puertas que solo puede medir una persona (no bloquean)

- Que el bajo y la torre se lean como un 商業ビル con base comercial. El bajo puede tener otro acabado si su cornisa y su banda de tienda casan con el ritmo de la torre (lectura de Yui).
- Que la pared de un solo flanco se lea como composición y no como error.

### Dependencias

Commit 0: fusible `fabricTall` y campo `podium?` en cityFabricTypes.ts. Orden de merge: D4-5 y D4-3 → D4-2 → re-validar D2-5 (test/streetLayout.test.ts y sus puertas) → D4-4, que lee el plan final → D4-1. Si D2-5 entra antes, el integrador re-pasa sus puertas igualmente.

### Votos

- **Aiko Tanabe — Dirección creativa e inmersión** — a favor con condición — [lectura ferroviaria] La métrica de suelo del 駅名標 y de los carteles de vía es la MISMA en D4-2, D4-3 y D4-4, para que el integrador mida una sola cosa sobre el conjunto: contraste de luminancia de la cara del tablero contra un anillo de su propio alto alrededor ≥ 2:1 en cada pose de las trece y de la hoja de 30 donde se ven, de día y a las 22:00. La puerta nocturna «luna ≤ 0,5 × la de mediodía» se queda solo como dato declarado y NO bloquea: no protege ninguno de los cinco daños (la noche que deslumbra ya la cubren instrumentos ≥ 4,5:1 y ≤ 1 % de píxeles a 255). Con esto Dōtonbori de noche sigue siendo un cañón encendido.
- **Marco Ferretti** — a favor con condición — [presupuesto] (1) Cuenta honesta de triángulos. Los pools del tejido abarcan el anillo, y la sectorización está apagada por defecto (78 de 89 pools se dibujan enteros). Por eso el «≤ +2k en vista» no existe: el tope es +6,5k dibujados en cada frame. Se mide como delta de renderer.info.render.triangles en la peor de las 66 poses, no como estimación por frustum. (2) La pieza nueva (bajo/torre) vive en el mismo pool, con el mismo tagGroup, y sigue siendo sectorizable: __semanticHash idéntico con ?sectors=1/4/8. (3) La GPU se juzga en las dos sondas del iPhone con fabrictall por defecto. Si la nocturna suspende, el peldaño es fabrictall=off antes que cualquier fusible de cielo. Las condiciones de lectura ferroviaria, órbita, noche (≤ 1 % de píxeles quemados, instrumentos ≥ 4,5:1, luna de noche ≤ 0,5× la de mediodía) y acabado del acta las suscribo tal cual: protegen de daños con su umbral y no tocan las alturas.
- **Yui Sakamoto** — a favor con condición — [accesibilidad (sustituye a la puerta de quemado nocturno tal como está escrita)] En la condición nocturna, cambiar «≤ 1 % de los píxeles de la luna tienen un canal a 255» por «≤ 1 % de los píxeles de la luna tienen LOS TRES canales ≥ 250», es decir, blanco quemado. Un neón saturado tiene, por definición, un canal a 255 sin estar quemado. Con la redacción actual, el cañón encendido de Dōtonbori (la pose que más reclama, a 15) suspende por estar saturado y no por deslumbrar: es una condición de neutralidad disfrazada. Lo demás se queda igual: instrumentos y HUD ≥ 4,5:1 y no menos que hoy, y luna a las 22:00 ≤ 0,5× la de las 13:00. Se mide con el mismo arnés con ?canon a 22:00, contando los píxeles con min(R,G,B) ≥ 250 dentro de la máscara de la luna.
- **Diego Reyes** — a favor con condición — [acabado (y determinismo del contrato entre ficheros): hoy el sombreador de fachada reconoce una instancia del tejido porque su rojo supera a su azul (facadeShader.ts:604, `if (vColor.r > vColor.b)`), y cityFabric.ts:200 codifica rojo − azul = 1 − energía nocturna. Si la energía youth sube a 1,0, ese margen vale 0: los lotes youth dejan de leerse como tejido. Pierden el plano de valor de la fila 2 (FABRIC_ROW_PLANE 0,66) y ya no se distinguen de las torres, que también dan fNight = 1. D4-2 no puede tocar facadeShader.ts y D4-3 no puede tocar cityFabric.ts, así que nadie lo arreglaría en la tanda.] La energía nocturna youth de FABRIC_NIGHT_ENERGY queda ≤ 0,96, no 1,0, para que rojo − azul ≥ 0,02 en toda instancia del tejido. Lo que se ve no cambia: es un 4 % sobre la propuesta y la subida de 'other' a 0,6 queda intacta. Se mide con un test en node que recorre el instanceColor real de los pools del tejido, con fabrictall activado y desactivado, y exige r − b ≥ 0,01 en el 100 % de las instancias.
- **Haruto Endo** — a favor con condición — [accesibilidad / lectura ferroviaria (señales)] Con fabricTall, la banda de kanban/shopM de los BAJOS (9–10 u del eje, por debajo de 6 m) y las ventanas encendidas a energía 0,6–1,0 que caen a menos de 20 u de la vía y por debajo de 6 m no tienen ningún color emisor a ΔE2000 < 15 del rojo, el verde ni el amarillo de las señales y testigos. Es justo la franja donde un aspecto se confunde con un escaparate. Se mide en node, cruzando el plan de bajos de D4-2 (front, floors) con la paleta real que use facadeLayout/facadeShader tras D4-3. No limita altura, energía ni saturación: naranja, magenta, azul o cálidos quedan libres.
- **Lena Vogt** — a favor con condición — [accesibilidad (nada parpadea; instrumentos y HUD legibles de noche) y lectura ferroviaria] Firmo las condiciones del acta tal como están, y retiro la mía de «noche intacta ±10 %»: queda sustituida por las de daño (≤ 1 % de píxeles quemados, instrumentos y HUD ≥ 4,5:1, luna de noche ≤ 0,5× la de mediodía). Solo añado una cosa: el contraste de instrumentos y HUD se mide también en la captura 844×390 con HUD y safe-area de nagoya-cab-night y dotonbori-cab-night, no solo en la de escritorio sin HUD, porque los chips del HUD apaisado son translúcidos y se apoyan sobre la luna. Umbral: texto del HUD ≥ 4,5:1 contra el fondo real detrás del chip. Si falla, se arregla el fondo del chip, nunca bajando el tejido.
- **Sam Okafor** — a favor con condición — [determinismo/fusible/veto (fusibles ortogonales para que la escalera C2 atribuya), y también accesibilidad nocturna] La energía nocturna de un lote viaja en el rojo menos azul del color de instancia: facadeShader.ts:600 la lee como fNight = 1 − (r − b), y D4-3 la va a leer para elegir el kanban de youth. Por eso D4-2 tiene que dejar ese canal con un contrato escrito y probado. (1) Cuál es la codificación, qué valores toma la torre (fNight = 1) y qué valores toma el lote youth frente al resto, con fabrictall en on y en off. (2) El bajo (podium) y la torre del mismo lote llevan la misma energía y el mismo plano de valor (FABRIC_ROW_PLANE), y ninguna instancia nueva cae en un valor que el sombreador confunda con una torre gris. Medible: test en node sobre los colores de instancia reales del plan, en las dos posiciones del fusible. Además, la puerta nocturna (≤ 1 % de la luna con un canal a 255, instrumentos y HUD ≥ 4,5:1) se mide con D4-2 solo y con D4-2 + D4-3, en las cuatro combinaciones de fabrictall × facadefam, a las 22:00 en nagoya y dotonbori.

## D4-3 · Familias de acabado en torres y tejido alto, y kanban con voz propia de día y de noche en youth y downtown

*Propuesto por: Yui Sakamoto, Aiko Tanabe, Haruto Endo, Lena Vogt, Marco Ferretti, Diego Reyes, Sam Okafor.*

### Qué se ve

Las torres y los bloques de más de 2 plantas dejan de ser el mismo gris lila. Salen cinco familias:
- cristal oscuro de muro cortina que refleja el cielo;
- hormigón blanco;
- azulejo cálido;
- prefabricado gris;
- panel de color apagado.
El cilindro de Fukuoka y las torres de Nagoya ganan retícula. Aparecen tres planos de valor: pared de calle, torres oscuras recortadas contra el cielo claro, y lejanía velada.

De día, los kanban tienen valor propio y dejan de igualar el del muro. De noche, en youth y downtown, emiten por encima de las ventanas, estáticos y sin bloom.

Secundario: las ventanas beige del borde de Susukino pasan a escala de planta con marco.

### Poses que reclama (magnitud mínima; el build de hoy vale 10)

- fukuoka-cab-day-4x3: ≥ 13 (estimado 14)
- dotonbori-cab-night: ≥ 13 (estimado 14)
- nagoya-cab-day: ≥ 13
- nagoya-cab-night: ≥ 13
- kamakura-cab-day-4x3: ≥ 13
- tokyo-cab-day-4x3: ≥ 13
- No cuentan para el mínimo: susukino-cab-day 12 (secundario); tokyo-platform-cctv 12; kiyomizu-exterior-dusk 11.
- Fuera de la prueba: hoja exterior y hoja nocturna de 30 estaciones (Chūkagai, Shinsekai, Ginza, Sendai) y hoja B de 18:45 y 21:30.

### Cómo se construye

FICHEROS EXCLUSIVOS:
- src/game/facadeShader.ts, src/game/facadeLayout.ts y src/game/City.ts;
- src/game/ArtPass021.ts (solo el material de ventanas del borde de Susukino);
- test/facadeLayout.test.ts y test/facadeKanban.test.ts.
NO toca cityFabric*.ts (D4-2), Scenery.ts (D4-4) ni Game.ts.

1) Familia por edificio, en el VÉRTICE.
- Se calcula de `vFacadeSeed`, que ya existe como `flat` en las dos variantes: en la baked sale de aFacade.w (facadeShader.ts:322) y en la instanciada de fCell = instanceMatrix[3].xz (:333–334).
- Se pasa al fragmento como `flat varying uint vFacadeFam`: 0 hashes nuevos por fragmento.
- Semilla fija (es artwork, como signage): sin llamadas a rngCity.
- Se aplica SOLO a volúmenes de más de 2 plantas (altura de vFacadeDim > 2·FLOOR_H + ε). Los de ≤ 2 plantas, que son los bajos de D4-2, las casas de Scenery y las de D4-4, conservan el muro de hoy.
- Cada familia fija la pared A/B, el peso del cristal y el espejo de horizonte desde un array de uniforms. No se añade NINGÚN define: siguen dos programas, 'metric-facade-v1' y '-baked'.
- La familia NO lee vColor. r − b y g siguen siendo energía y plano del tejido, por el contrato de D4-2.

2) Clamp (facadeShader.ts:599). Para las instancias con familia, el clamp 0,92–1,08 lo sustituye el rango de su familia. La lectura de energía (:601) y del plano de fila (:604) no cambia.

3) Kanban (:614–623).
- Se quita la normalización a la luminancia del muro: el kanban de día toma un valor propio en [KANBAN_DAY_MIN, 1].
- De noche, el multiplicador de emisión del kanban sale de un uniform NUEVO por material, `uFacKanbanNight` (por defecto 1), que se añade en FacadeMaterialOptions.
- City.ts lo pone a 1,6–2,2 SOLO en los materiales de distrito youth y downtown (themeGroups). Nunca se decide con un umbral sobre fNight.

4) City.ts:974–1003. El cilindro de Fukuoka y las torres de Nagoya pasan a la familia de cristal con retícula. Al salir por vFacadeSeed, cada torre baked tiene su familia.

5) ArtPass021.ts, secundario. El material de ventanas del borde de Susukino pasa a escala de planta con marco, dentro del contrato art021.

FUSIBLE: `?facadefam=off` → GfxFlags.facadeFamilies, por defecto true. Off devuelve exactos los colores, el clamp y los kanban de hoy. `?facade=legacy` sigue existiendo y gana.

### Presupuesto (topes duros)

- Draws, triángulos, texturas y programas: 0. renderer.info.programs igual en las 66 poses.
- Pase de sombra: 0. art021 sin cambio. CPU por frame: 0.
- Fragmentos: ≤ 8 ALU por píxel de fachada y 0 hashes nuevos en el fragmento.
- p95 de escritorio en dotonbori-cab-night ≤ +8 % frente a `?facadefam=off`, intercalado ×3.

### Vetos y condiciones anteriores que levanta

(1) «El rótulo difiere de su fachada por tono, no por valor; nunca más saliente que la ventana». Evitaba competir con el 駅名標; ahora lo evita el SUELO único del tablero.
(2) La energía nocturna neutra de los rótulos y la luma ±3 %. Evitaban una noche que deslumbrara; ahora lo cubren el contraste de instrumentos y HUD y el techo de blanco quemado.
(3) El clamp de tinte de ±8 %. Evitaba manchas y patrón; ahora lo cubre la regla anti-patrón por familia.

### Condiciones (cada una protege un daño y dice cómo se mide)

- **[lectura ferroviaria]** SUELO del tablero, métrica única, idéntica a D4-2 y D4-4. Cara del 駅名標, del 踏切 y de los carteles de vía contra un anillo de su propio alto ≥ mín(2:1, hoy), de día y a las 22:00. Ningún emisor de kanban dentro del rect del tablero ampliado 1× por lado. El atlas de kanban no cambia de contenido: nada parecido a kanji roto ni a una marca real.
  - *Se mide:* El arnés sobre las capturas de cabina con 駅名標 (las poses de la prueba y la hoja diurna y nocturna de 30).
- **[accesibilidad]** Colores de señal. Toda emisión nocturna (kanban y ventanas) y todo color de kanban queda a ΔE2000 ≥ 15 del rojo, el verde, el amarillo y el blanco de las señales y los testigos.
- El albedo DIURNO de familia se compara solo con rojo, verde y amarillo, y solo por debajo de 6 m y a menos de 20 u de la vía. El hormigón blanco y el cristal no se comparan con el blanco de señal.
- Todo emisor a menos de 6 m de altura y a menos de 40 u del eje mantiene ΔE2000 ≥ 15 también bajo simulación deutan y protan (Machado 2009, severidad 1).
- Ningún emisor rojo o verde saturado por debajo de 6 m y a menos de 20 u.
- Nada parpadea.
Como el kanban de cada instancia sale de la paleta de 4 colores de su material, probar todas las paletas de los materiales presentes en la franja equivale a probarlo instancia a instancia. Tras el merge de D4-2, el test cruza getFabricLots() y su `podium` para confirmar qué materiales caen en la franja de 9–10 u (condición de Haruto, medida sobre el plan integrado).
  - *Se mide:* Test en node en test/facadeKanban.test.ts, sobre las paletas reales de facadeLayout y el array de familias, separando emisión de albedo.
- **[accesibilidad]** Noche legible, la misma que en D4-2. Instrumentos y texto del HUD ≥ 4,5:1 y no menos que hoy, también en 844×390 con HUD. ≤ 1 % de la luna con los tres canales ≥ 250. Se mide solo y junto con D4-2, en las cuatro combinaciones de fusibles.
  - *Se mide:* El arnés con `?canon` a 22:00, en nagoya-cab-night y dotonbori-cab-night.
- **[determinismo/fusible/veto]** Alcance declarado y fusibles que atribuyen.
- El multiplicador nocturno del kanban vale 1 en todo material fuera de youth y downtown, con las dos tablas de FABRIC_NIGHT_ENERGY (la de hoy y la de D4-2), y su comportamiento no depende de fabrictall.
- La energía nocturna por instancia es idéntica con facadefam on y off.
- La familia no lee vColor.
  - *Se mide:* Test en node que reproduce la decodificación del sombreador (uFacKanbanNight × fNight) sobre el instanceColor de torres y tejido.
- **[acabado]** Sin patrón ni moiré:
- ninguna fila con la misma familia en 6 lotes seguidos;
- como mucho 2 torres contiguas de la misma familia por estación;
- en nagoya-cab-day se ven ≥ 2 familias distintas entre las torres baked;
- sin bandas de moiré en la retícula del cilindro de Fukuoka a 640×480.
  - *Se mide:* Test del hash de familias sobre el plan real; arnés en fukuoka con zoom 2× y en nagoya-cab-day.
- **[presupuesto]** +0 draws, +0 programas (dos de fachada) y +0 texturas; art021 sin cambio; ≤ 8 ALU por píxel; p95 ≤ +8 %.
  - *Se mide:* renderer.info.programs y `__table()` en las 66 poses; test art021Contract; p95 intercalado ×3.
- **[determinismo/fusible/veto]** Familia por hash de semilla fija y sin llamadas a rngCity. `?facadefam=off` da diff de píxeles 0 en las trece. El semántico no cambia. El tone mapper no se toca.
  - *Se mide:* `?canon&checkWorld`, diff de capturas con el fusible apagado y test de gfxFlags.

### Puertas que solo puede medir una persona (no bloquean)

- Que el cristal oscuro en masa no pese demasiado en la bruma del atardecer.
- Que los kanban de día saturados no choquen con el neón de estación de D2-3 (hoja de 30).

### Dependencias

Commit 0 (fusible `facadeFamilies`). Independiente en ficheros. Su test de ΔE se completa sobre el plan integrado tras el merge de D4-2. Si el conjunto de noche pasa del techo de blanco quemado, el primer peldaño es facadefam=off, antes que tocar alturas.

### Votos

- **Aiko Tanabe — Dirección creativa e inmersión** — a favor con condición — [lectura ferroviaria] El suelo del 駅名標 se mide igual que en D4-2: contraste de su cara contra un anillo de su propio alto ≥ 2:1, y ningún emisor de kanban dentro del rectángulo proyectado del tablero ampliado 1× por lado. No se usa «el mayor contraste de Weber de todo el rectángulo 3×»: de noche un kanban encendido sobre negro tiene un Weber enorme por definición, y esa regla obligaría a apagar el neón justo en las poses que reclama el paquete (dotonbori y nagoya de noche). Se mide con el arnés sobre las capturas de cabina con 駅名標 y en la hoja nocturna de 30.
- **Marco Ferretti** — a favor con condición — [determinismo/fusible/veto] Realizabilidad. El clamp de facadeShader.ts:599 vive dentro de `#if !defined(FACADE_BAKED)`, y el cilindro de Fukuoka y las torres de Nagoya (City.ts:984/1003) son BAKED. No tienen instanceMatrix, y su modelMatrix es una sola por malla fusionada, así que un hash por modelMatrix les daría UNA familia a todas. Por tanto: (1) en la variante baked, la familia sale de la semilla por edificio que ya viaja en aFacade.w (vFacadeSeed); en la instanciada, de fCell (instanceMatrix[3].xz), que ya se calcula en el vértice; (2) se elige en el sombreador de VÉRTICE y viaja como varying `flat`, con 0 hashes nuevos por fragmento (sostiene el tope de ≤ 8 ALU por píxel); (3) siguen siendo dos programas de fachada, 'metric-facade-v1' y '-baked', sin defines nuevos: renderer.info.programs igual en las 66 poses; (4) en la captura de nagoya-cab-day se ven ≥ 2 familias distintas entre las torres baked. Además (daño de presupuesto): de noche, la emisión ×1,6–2,2 del kanban la cubre el techo de ≤ 1 % de píxeles de la luna con un canal a 255, medido junto con D4-2.
- **Yui Sakamoto** — a favor con condición — [accesibilidad (colores de señal), redactada para que no anule el hormigón blanco ni el neón] (1) El ΔE2000 ≥ 15 frente al rojo, el verde, el amarillo y el BLANCO de señal se aplica a: toda emisión nocturna (kanban, ventanas de youth), a todo color de kanban de día, y a todo albedo de familia por debajo de 6 m y a menos de 20 u de la vía. NO se aplica al albedo diurno de muro frente al blanco de señal. Si no, la familia «hormigón blanco» y el muro cortina del cilindro de Fukuoka quedan prohibidos por construcción, y una señal apagada (que es lo que hay: ninguna está encendida) no se confunde con un muro iluminado por el sol. Se mide con el test en node sobre el array de familias y la paleta de kanban, separando emisión de albedo. (2) La misma regla de quemado que pongo en D4-2: los tres canales ≥ 250 en ≤ 1 % de la luna, no «un canal a 255», para que la emisión youth ×1,6–2,2 pueda ser saturada. (3) La familia se calcula desde la traslación de la instancia y NO debe leer los canales de vColor que el tejido ya usa como señal: r−b es la energía nocturna (facadeShader.ts:601–606) y g frente a (r+b)/2 es el plano de valor de fila de D2-2. El test de facadeLayout comprueba que la energía nocturna por instancia, con ?facadefam=on, sea idéntica a la de ?facadefam=off.
- **Diego Reyes** — a favor con condición — [accesibilidad (noche legible: deslumbramiento sobre instrumentos y señal) y lectura ferroviaria. El acta dice que el multiplicador nocturno del kanban se lee «del canal que ya existe», pero ese canal (fNight = 1 − (r − b)) vale 1,0 en todas las torres grises de todos los distritos, y con D4-2 youth irá a 0,96 o 1,0. Leído a pelo, el ×1,6–2,2 encendería los kanban de las torres de Nagoya, de Kioto y de toda la línea, no solo los de youth y downtown. Es justo la noche que parece día y que la puerta de 4,5:1 tendría que tumbar después.] El multiplicador de emisión del kanban > 1 se aplica SOLO a los distritos que el paquete declara (youth y, si se confirma, downtown). La discriminación se hace con un uniform por material de distrito, que D4-3 controla desde City.ts, o con el marcador del tejido (r > b) Y fNight ≥ 0,8. Nunca con fNight solo. Se mide con un test en node que reproduce la decodificación del sombreador con las dos tablas de FABRIC_NIGHT_ENERGY (las de hoy y las de D4-2) y con el instanceColor de las torres: multiplicador = 1 en todo instancia o material fuera de los distritos declarados. En el arnés, nagoya-cab-night (downtown) y una pose nocturna de Kioto quedan con su luma de luna dentro del techo de 0,5× la del mediodía.
- **Haruto Endo** — a favor con condición — [accesibilidad / lectura ferroviaria (señales)] La regla «ningún emisor rojo o verde saturado por debajo de 6 m ni a menos de 20 u de la vía» y la de ΔE2000 ≥ 15 se miden sobre el PLAN FINAL integrado, no solo sobre la paleta: los bajos de D4-2 a 9–10 u y las piezas de D4-4 a 8,5–14 u están todos en esa franja. La familia y el color del kanban que el hash asigna a cada instancia de esa franja se comprueban uno a uno, en un test node que recorra getFabricLots() con su campo podium. Fuera de esa franja los kanban de youth/downtown quedan libres de saturación y de energía.
- **Lena Vogt** — a favor con condición — [accesibilidad (colores a ΔE2000 ≥ 15 de los de señal, también para quien no distingue rojo y verde) y lectura ferroviaria (ninguna señal encendida aparente)] Mantengo mis dos condiciones innegociables, que el acta ya recoge: emisión estática, sin parpadeo, y ΔE2000 ≥ 15 de rojo, verde, amarillo y blanco de señal y de testigos. Añado una más, solo para el emisor que podría confundirse con un aspecto: todo kanban o emisión de familia a menos de 6 m de altura y a menos de 40 u del eje conserva ΔE2000 ≥ 15 frente a los colores de señal también con la simulación de deuteranopía y protanopía (Machado 2009, severidad 1). Se mide con un test en node sobre la paleta real y el array de familias. No toca los rótulos altos ni las paredes de kanban por encima de las ventanas, que son lo que el paquete tiene que enseñar.
- **Sam Okafor** — a favor con condición — [determinismo/fusible/veto (fusible que aísla su cambio) y accesibilidad (techo nocturno donde no toca)] Ni el refuerzo de kanban de noche (×1,6–2,2) ni el permiso para que el kanban supere el valor de su muro pueden decidirse solo con un umbral sobre fNight. Hoy fNight vale 1 en TODAS las torres grises, que no tienen rojo sobre azul, y después de D4-2 el «resto» pasa de 0,22 a 0,6. Con un umbral, el refuerzo de youth se encendería en las torres de cualquier distrito, Nagoya incluida, y su comportamiento cambiaría según fabrictall. Lo que pido: el aviso de youth/downtown es explícito (un uniform por material de distrito o un bit reservado del canal, documentado junto al de D4-2). Y se demuestra: (1) en una estación no youth/downtown, a las 22:00, con facadefam=on frente a off, la luma de los kanban de las torres cambia ≤ el ruido de la captura; (2) con fabrictall=off el refuerzo de youth sigue cayendo solo en youth. Medible: test de shader/paleta en node y arnés en las cuatro combinaciones de fusibles. Esto no recorta nada de lo que el paquete enseña en dotonbori, nagoya o fukuoka.

## D4-4 · Franja de valla: borde 沿線 vertical y a escala humana entre 8,5 y 14 u (18 u en quiet)

*Propuesto por: Marco Ferretti, Diego Reyes, Haruto Endo, Aiko Tanabe, Lena Vogt, Sam Okafor.*

### Qué se ve

Entre la valla (7 u) y lo construido aparece el borde de cualquier línea japonesa.

En urban y mid, donde el plan del tejido deja hueco:
- ブロック塀 y setos;
- pares de 自販機, sin luz;
- aparcamientos de bicis;
- 物置 y garajes;
- traseras de casa de 1–2 plantas con tejado a dos aguas.

En quiet: 蔵, graneros, huertos cercados y 生垣, al 30–40 % de densidad.

Son las verticales más cercanas después de los postes, y dan escala y velocidad al primer plano.

### Poses que reclama (magnitud mínima; el build de hoy vale 10)

- tokyo-cab-day-4x3: ≥ 13
- fukuoka-cab-day-4x3: ≥ 13
- kamakura-cab-day-4x3: ≥ 13
- tokyo-platform-cctv: ≥ 13
- No cuentan: takayama 12, nara 12, nagoya-cab-day 12.
- Fuera de la prueba: media hoja de 30 estaciones de día (Fukuoka, Kamakura, Yokohama, Sendai, Hiroshima).

### Cómo se construye

FICHEROS EXCLUSIVOS:
- nuevos src/game/nearRowLayout.ts (plan puro, sin three, probado en node), src/game/nearRow.ts (mallas) y test/nearRow.test.ts;
- UNA llamada en src/game/Scenery.ts, que es exclusivo de este paquete en la tanda.
El nombre de flujo 'near-row' lo registra el integrador en Rng.ts (WorldStream) en el commit 0.

Lee SOLO en lectura:
- getFabricLots() con `podium?` (en paralelo prueba con un plan simulado; tras el merge de D4-2, con el real);
- houseSlotKeepOuts(), poleKeepOuts() y groveLayout;
- fabricSightTargets()/fabricSightLines(), con las piezas como sólidos;
- PLATFORM_GEOM y el volumen de estación con sus cámaras;
- CROSSING_GAP_HALF (corridorLayout.ts), TRENCH_APPROACH y FABRIC_COAST;
- orbitFront/orbitBlocks con ORBIT_VIEWS_START;
- FABRIC_NIGHT_ENERGY/fabricNightEnergy y makeFacadeMaterial.

Banda lateral: 8,5–14 u en urban/mid y 8,5–18 u en quiet. La altura de cada pieza la acotan el cono de visión y orbitFront en su frente; no hay tope general de altura.

Apoyo: groundHeightAt en las cuatro esquinas y base hundida 0,1 u. Si el escalón bajo la huella pasa de 0,8 u, no se construye.

Geometría: dos InstancedMesh, ambas con tagGroup y castShadow false.
(a) Casas y 物置: caja + tejado prisma de 18 tri.
- Material: UNA instancia propia de makeFacadeMaterial, con instanceColor puesto, para que la clave de programa coincida con el 'metric-facade-v1' ya compilado.
- Kanban apagado (share 0).
- Color de instancia codificado con el contrato de D4-2: media = shade, r − b = 1 − energía 'other', g = plano de fila 1.
- Al tener ≤ 2 plantas, no recibe familia de D4-3.
- ≤ 15k tri del total.
(b) Muros, setos, 自販機 y bicis: cajas de 10–12 tri con colores por instancia y makeArtMaterial('opaque') del kit. Sin programa nuevo.

NINGUNA pieza emite luz en esta tanda, 自販機 incluidos, y ninguna lleva librea de una marca real.

FUSIBLE: `?nearrow=off` → GfxFlags.nearRow, por defecto true.

### Presupuesto (topes duros)

- Draws: ≤ +2 en todas las poses, de día y de noche. Integrado con D4-2 y D4-3: ≤ +3 de día y ≤ +3 de noche sobre la candidata.
- Triángulos: ≤ 40k en el anillo (casas ≤ 15k), con assertNearRowBudget invocado por el builder y ejercido por el test. Delta MEDIDO de renderer.info.render.triangles de D4-2 + D4-4 en la peor de las 66 poses ≤ +48k.
- Texturas: 0. Programas: 0. Pase de sombra: 0 draws y 0 tri.
- Construcción ≤ 40 ms de escritorio. CPU por frame: 0.
- p95 integrado de escritorio en dotonbori-cab-night y nagoya-cab-day ≤ +20 % frente a todos los fusibles apagados. Si se pasa, el primer recorte es la densidad en quiet, nunca la banda urbana.

### Vetos y condiciones anteriores que levanta

La prohibición de construir en la franja de 7–15 u (acta D2-2), el «nada en tramo quiet» y la parte de VEG-3 que impedía ocupar quiet.

Evitaban tres daños: tapar carteles, 駅名標 o 踏切; invadir el gálibo o el CCTV; y que se leyera moho o patrón en el suelo. Ahora:
- conos de visión con las piezas como sólidos y volumen de estación;
- nada dentro de 8,5 u;
- piezas verticales, no pintura;
- en quiet, solo piezas rurales.

Lena y Diego retiraron el tope general de 1,2 m y nadie lo exige: no entra.

### Condiciones (cada una protege un daño y dice cómo se mide)

- **[lectura ferroviaria]** Visión, gálibo y paso a nivel, con las piezas como sólidos:
- fabricSightLines() da 0 cortes en los mismos objetivos que el tejido, y tracksideClearance da 0 oclusiones;
- 0 piezas dentro del footprint de 70 m, del volumen del CCTV o de CROSSING_GAP_HALF + 30 u;
- nada a menos de 8,5 u del eje; ninguna caja corta el corredor.
  - *Se mide:* Test en node sobre el anillo entero.
- **[lectura ferroviaria]** SUELO del tablero, métrica única, idéntica a D4-2 y D4-3. Los carteles de vía (aproximación a −7,5 u, hectométricos a −5,98 u) con piezas detrás conservan ≥ mín(2:1, hoy) contra un anillo de su propio alto, de día y a las 22:00. Si una pieza lo rompe, se desplaza o cambia de tipo; la banda no se baja.
  - *Se mide:* El arnés en tokyo, fukuoka y kamakura 4:3, en el CCTV y en la hoja de 30.
- **[accesibilidad]** Ninguna señal aparente:
- 0 piezas con emisión;
- los colores de pieza quedan a ΔE2000 ≥ 15 del rojo, el verde y el amarillo de señal, también bajo simulación deutan y protan (Machado 2009, severidad 1);
- ninguna librea de marca real.
  - *Se mide:* Test en node sobre la paleta de nearRow y sobre el material (emissive 0).
- **[acabado]** El tren en la exterior: orbitBlocks = 0 contra ORBIT_VIEWS_START para cada pieza.
  - *Se mide:* test/nearRow.test.ts.
- **[acabado]** Apoyo, solapes y patrón:
- la base está a groundHeightAt −0,1/+0 u en cada esquina;
- 0 solapes con lotes del tejido (bajo incluido), casas de Scenery, postes o bosquetes (obstaclesOverlap con 0,3 u de aire);
- ≥ 0,3 u de aire a la valla;
- en cualquier ventana de 8 piezas seguidas por lado, ≥ 3 tipos y ningún par tipo+tamaño 3 veces seguidas.
  - *Se mide:* Test en node sobre el plan.
- **[presupuesto]** Los topes, sumados a los de D4-2 y medidos sobre la integración: draws ≤ +3 de día y de noche, triángulos dibujados ≤ +48k en la peor pose, programas iguales, pase de sombra idéntico, construcción ≤ 40 ms y p95 del conjunto ≤ +20 %.
  - *Se mide:* `__table()`, data-render-info y renderer.info.programs en las 66 poses; p95 intercalado ×3.
- **[determinismo/fusible/veto]** Flujo 'near-row' propio y sin Math.random. `?nearrow=off` devuelve el semántico de hoy. El semántico es idéntico con `?sectors=1/4/8`. El color de instancia de las casas cumple el contrato de energía de D4-2 (r − b ≥ 0,01). La referencia la re-captura el integrador.
  - *Se mide:* `?canon&checkWorld`, test de worldHash y test en node del instanceColor.

### Puertas que solo puede medir una persona (no bloquean)

- En movimiento a 80 km/h, que el ritmo no se lea como ruido.
- Que en quiet se lea campo habitado y no «cajas urbanas en el prado».

### Dependencias

Commit 0: fusible `nearRow`, nombre de flujo 'near-row' en Rng.ts y campo `podium?` en cityFabricTypes.ts. Se rebasa y se re-mide DESPUÉS de D4-2 y de D2-5. Si D2-5 se retrasa, reserva las bandas de calle del plan del tejido.

La puerta de entrada se mide contra el build de hoy, como manda la regla 1. Además se publica la medida dejando el paquete fuera sobre el build integrado (todo encendido frente a todo menos D4-4), que no bloquea.

### Votos

- **Aiko Tanabe — Dirección creativa e inmersión** — a favor con condición — [lectura ferroviaria / accesibilidad (señales)] Los 自販機 y cualquier pieza de la franja son SIN luz propia de noche, o si emiten, su color queda a ΔE2000 ≥ 15 del rojo, verde, amarillo y blanco de señal y ninguno es rojo o verde saturado (están por debajo de 6 m y a menos de 20 u de la vía, la regla de Haruto). Además, los carteles de vía con piezas de la franja detrás conservan contraste ≥ 2:1 contra un anillo de su propio alto (la misma métrica que D4-2). Se mide con un test en node sobre la paleta de nearRow y con el arnés en tokyo, fukuoka, kamakura 4:3 y CCTV, de día y a las 22:00.
- **Marco Ferretti** — a favor con condición — [presupuesto] (1) Igual que el tejido, dos InstancedMesh a escala de anillo no tienen frustum que muerda. El tope real es ≤ 40k tri dibujados en CADA frame, no «+12k en vista». Suma con D4-2: delta de renderer.info.render.triangles ≤ +48k en la peor de las 66 poses, medido. (2) La malla de casas usa el sombreador de fachada, cuyo vértice es caro (hash por instancia y signos). Esa malla se queda en ≤ 15k tri del total, y el resto va en makeArtMaterial('opaque'). (3) Ningún programa nuevo: la malla de casas lleva instanceColor como el tejido, para que la clave de programa coincida con un 'metric-facade-v1' ya compilado (sin una variante USE_INSTANCING_COLOR distinta). Se comprueba con renderer.info.programs.length igual en las 66 poses. (4) Construcción ≤ 40 ms de escritorio, medida en el arranque. Las condiciones de lectura ferroviaria, órbita, apoyo y anti-patrón del acta las suscribo tal cual. No pido el tope de 1,2 m.
- **Yui Sakamoto** — a favor
- **Diego Reyes** — a favor
- **Haruto Endo** — a favor con condición — [lectura ferroviaria y accesibilidad] (1) Carteles de vía como SUELO en lugar de un tope de 1,2 m. Cuando una pieza de near-row queda detrás de un cartel de aproximación (−7,5 u) o de un poste hectométrico (−5,98 u) visto desde la cabina, la cara del cartel conserva un contraste de luminancia ≥ 2:1 contra un anillo de su propio alto, en las poses y en la hoja de 30 de día y de noche (el mismo instrumento que la condición de D4-2). Si no lo cumple, esa pieza se desplaza o cambia de tipo. No se baja la banda.
(2) Los 自販機 no llevan librea de ninguna marca real (nada de rojo con onda blanca ni azul corporativo con logotipo). Si su frente se ilumina de noche, es estático y su color queda a ΔE2000 ≥ 15 del rojo, verde, amarillo y blanco de señal. Se mide con un test node sobre la paleta de nearRow y con el arnés a las 22:00.
- **Lena Vogt** — a favor con condición — [lectura ferroviaria (ninguna señal encendida aparente) y accesibilidad] Retiro mi tope general de ≤ 1,2 u: los conos de visión con las piezas como sólidos protegen mejor los carteles que un techo de altura, y un muro bajo desde la cabina es una astilla. Lo único que añado es que, si los 自販機 (o cualquier pieza de la franja) emiten de noche, su emisión es estática y neutra o fría, sin rojo, verde ni ámbar saturados, y queda a ΔE2000 ≥ 15 de los colores de señal, también en la simulación deutan/protan, porque están a menos de 15 u de la vía y a la altura de una señal. Se mide con un test en node sobre los colores de la pieza.
- **Sam Okafor** — a favor con condición — [presupuesto (techo conjunto de la tanda, no por paquete)] Sus casas usan el material de themeGroups/facadeShader, así que heredan las familias de D4-3, y su plan sale de getFabricLots() con el bajo de D4-2. Su presupuesto y su puerta de entrada se miden por eso sobre la integración, no sobre la base de hoy. (1) `__table()` y data-render-info en las 66 poses con D4-2 + D4-4 + D4-3 activos dan ≤ +3 draws de día y ≤ +3 de noche sobre la candidata, triángulos en vista ≤ +14k y pase de sombra idéntico. (2) El p95 de escritorio intercalado ×3 del conjunto en dotonbori-cab-night y nagoya-cab-day queda ≤ +20 % frente a todos los fusibles apagados. Si se pasa, el primer recorte es la densidad en quiet, nunca la banda urbana que reclama sus cuatro poses.

## D4-5 · Suelo parcelado en el sombreador del terreno: 田んぼ con espejo de cielo, 畑 y solares con junta

*Propuesto por: Diego Reyes, Aiko Tanabe, Sam Okafor, Haruto Endo, Marco Ferretti, Yui Sakamoto.*

### Qué se ve

La mitad baja de la luna deja de ser un color.

En el suelo orgánico, parcelas de 15–40 u separadas por 畦 oscuros con antialiasing:
- 田んぼ que en primavera, la estación canónica, toman el color de la bruma de su hora y en las otras estaciones pasan a verde, dorado y rastrojo;
- 畑 pardos con surcos;
- prado.

En el suelo mineral, solares de asfalto y grava con juntas rectas.

Desde la cabina se escorzan hacia el horizonte. Desde la exterior se lee la parcelación japonesa.

### Poses que reclama (magnitud mínima; el build de hoy vale 10)

- takayama-cab-day-4x3: ≥ 13 (estimado 14)
- nara-cab-day: ≥ 13
- enoshima-exterior-day: ≥ 13
- kiyomizu-exterior-dusk: ≥ 13
- No cuentan: fukuoka-cab-day-4x3 (13 solo si la pose cae en peso orgánico ≥ 0,5), nishiki 12, kamakura 12 y CCTV 12.
- Fuera de la prueba: hoja C-D-F de estaciones del año y hoja exterior de 30 (Uji, Arashiyama, Shirakawa-gō, Yoshino, Karuizawa, Kōyasan, Kanazawa).

### Cómo se construye

FICHEROS EXCLUSIVOS: src/game/terrainMaterial.ts, src/game/terrainArt.ts y test/terrainArt.test.ts. NO toca Game.ts: lo libera para D4-1.

En el fragmento que ya inyecta onBeforeCompile (terrainMaterial.ts:358–430), después del moteado y antes del bloque de flores:
- Coordenada: `vTerrXZ` (mundo), igual en el plano y en la cinta del terraplén, así que la parcela es continua en la costura. Retícula en highp, girada una constante única calculada en terrainArt.ts para que el lado largo siga las rectas del estadio. En las curvas se acepta el desvío.
- Celdas de 15–40 u, con filas en aparejo desplazadas por un hash de fila (para la condición de Haruto), y un hash por celda con semilla FIJA tipo mulberry32 que elige familia y tono.
- 畦 y juntas por `fract`, fundidos con `fwidth`.
- Peso desde vTerrOrg/vTerrMin. Sin agua donde el peso mineral > 0,3.
- Corte junto a la vía: en la cinta del terraplén, solo para |vTerrLat| ≥ 9 u, con fundido. En el plano no hace falta: bajo 9 u lo cubre la cinta.
- Fundido lejano por `length(vViewPosition)`, al tono del terreno entre 180 y 250 u.
- Fuera de 30 u alrededor de cada 踏切: posiciones de corridorLayout leídas al crear el material, como array de uniforms estático.

Agua del 田んぼ en primavera:
- mezcla hacia `fogColor`, que three ya declara en el fragmento (#ifdef USE_FOG);
- fogColor está en espacio de SALIDA (atmosphere.ts:113), así que se pasa a lineal con la conversión inversa antes de mezclar. Así comparte espacio con la niebla (regla 3 de AGENTS) y converge a ella con la distancia;
- factor ≤ 0,8, calibrado en takayama.
Si la captura previa da «nieve» o «charco gris», el agua toma el cenit atenuado antes que caer al plan B de geometría (Aiko).

Estación: un uniform nuevo en terrainMaterial.ts actualizado DENTRO de `setTerrainSeason`, que ya llama Game.

No se toca el búfer de color que repinta Seasons, ni MINERAL_CALM, ni el moteado. Las variantes lite y full llevan la misma función.

terrainArt.ts: paleta, hash y una función pura `parcelAt(x, z, org, min, season, lateral?)` gemela del sombreador, para que los tests sujeten la aritmética.

FUSIBLE: `?parcels=off` → GfxFlags.parcels, por defecto true. Plan B documentado (arrozales como geometría): +4 draws, no cabe de noche con D4-4.

### Presupuesto (topes duros)

- Draws: 0. Triángulos: 0. Texturas: 0 (puede reutilizar las lecturas de uTerrNoise que ya hay; 0 lecturas extra).
- Programas: la cuenta de `__table()` IGUAL. Siguen las mismas claves, terrain-plane-* y terrain-embankment-*, con más líneas y re-calentadas en warmup. No se añade ninguna clave.
- Pase de sombra: 0.
- Fragmento: ≤ 30 ALU por píxel de suelo, contando el bucle de 踏切.
- p95 de escritorio en nara-cab-day ≤ +5 % frente a `?parcels=off`. El veredicto lo da la sonda de mediodía del iPhone.
- CPU por frame: 0.

### Vetos y condiciones anteriores que levanta

SUE-3/C13 («sin línea ni junta en el suelo»), el «albedo por zonas» que el acta dejó fuera, el «nada en tramo quiet» para el suelo y la horquilla de contraste del asfalto de Aiko (0,08–0,20) en este suelo.

Evitaban el moiré de una trama a ras de suelo y que un patrón se leyera como baldosa o moho. Ahora se evitan con forma:
- celdas ≥ 15 u y 畦 ≥ 0,6 u con fwidth;
- corte a 180–250 u;
- hash sin período;
- bordes rectos orientados a la vía.

### Condiciones (cada una protege un daño y dice cómo se mide)

- **[lectura ferroviaria]** Nada dentro de la valla: 0 píxeles de parcela o 畦 a menos de 9 u del eje. En las 10 poses de cabina, el balasto y el borde de andén conservan un contraste RMS ≥ mín(1,2×, el valor de hoy) frente a un anillo de 20 px alrededor.
  - *Se mide:* Máscara del arnés en las 10 poses de cabina y test de parcelAt con la lateral.
- **[lectura ferroviaria]** Nada que cruce la vía fuera de un 踏切. Entre una línea de parcela perpendicular a la vía en un lado y la más cercana del otro lado hay ≥ 6 u de desfase a lo largo de la vía (filas en aparejo). Hay 0 líneas de parcela a menos de 30 u del centro de cada 踏切.
  - *Se mide:* test/terrainArt.test.ts con parcelAt, sobre el anillo entero y las posiciones de los 踏切.
- **[acabado]** Moiré y precisión. A 80 km/h, el `__frameDiff` de la mitad baja de la luna en takayama y nara, a DPR 1, es ≤ 1,15× el de la misma ráfaga renderizada a 4× y reducida (SSAA). Se repite en una pose con |x| o |z| > 3000 u. Ningún 畦 de menos de 1 px sin fundido fwidth, y 0 parcelas más allá de 250 u.
  - *Se mide:* Ráfaga de 30 fotogramas del arnés, con la referencia SSAA del mismo build; máscara a 250 u.
- **[acabado]** Sin patrón. Ninguna celda vecina repite el mismo par familia+tono, y nunca hay 6 parcelas seguidas del mismo tamaño en una fila.
  - *Se mide:* Test en node sobre el hash, más la captura de enoshima y la hoja de 30.
- **[accesibilidad]** Ningún tono de parcela, agua incluida, a menos de ΔE2000 15 del verde y del amarillo de señal. A las 22:00 la luma media de las parcelas de agua es ≤ 1,2× la del terreno de al lado: agua que brilla sin fuente sería un artefacto.
  - *Se mide:* Test sobre la paleta en node; arnés a las 22:00 en nara.
- **[acabado]** El agua no flota gris contra su cielo: a ≥ 150 u converge al color de la banda de niebla con ΔE2000 ≤ 3, en takayama a las 10:30 y en kiyomizu al atardecer.
  - *Se mide:* El arnés, muestreando píxeles de parcela lejana frente a la banda de niebla.
- **[presupuesto]** 0 draws, 0 triángulos y 0 texturas. Programas iguales con las mismas claves. ≤ 30 ALU por píxel, y p95 en nara ≤ +5 %.
  - *Se mide:* renderer.info y `__table()` en las 66 poses; p95 intercalado ×3.
- **[determinismo/fusible/veto]** Semilla fija y sin Math.random. `?parcels=off` da diff de píxeles 0 en las trece. El semántico no cambia (no hay atributo nuevo). __checkWorld queda limpio en las cuatro estaciones: el repintado estacional no toca nada de esto.
  - *Se mide:* `?canon&checkWorld` con y sin el fusible; test de gfxFlags.

### Puertas que solo puede medir una persona (no bloquean)

- Que el agua de mediodía no se lea «nieve» ni «charco gris». Dato de apoyo de Yui, que no bloquea: a 60–120 u, ΔE ≥ 8 entre el agua y el terreno de al lado en takayama a las 10:30.
- Que la retícula no se vea demasiado regular desde la exterior.
- Que en el CCTV monocromo siga el viewFleck de esa cámara.

### Dependencias

Commit 0 (fusible `parcels`). Antes de abrir el worktree, el integrador hace una captura cruda de takayama y nara con solo el tono de agua y sin 畦. Debe llegar a 13; si no llega, primero se prueba el cenit atenuado. Ningún otro paquete toca sus ficheros. Es el primero en mergear.

### Votos

- **Aiko Tanabe — Dirección creativa e inmersión** — a favor con condición — [acabado (moiré)] La puerta de moiré NO se mide como «__frameDiff ≤ 1,15× el de hoy». Hoy el suelo es un color liso, así que cualquier parcela legítima sube la diferencia entre fotogramas en movimiento, y esa puerta suspendería el paquete por hacer justo lo que tiene que enseñar. Se mide como EXCESO sobre una referencia sin aliasing del mismo build: la ráfaga de 30 fotogramas a 80 km/h en la mitad baja de la luna de takayama y nara, a DPR 1, con __frameDiff ≤ 1,15× el de la misma ráfaga renderizada a 4× y reducida (SSAA). Se mantiene: ningún 畦 de menos de 1 px sin fundido fwidth y 0 parcelas más allá de 250 u.
- **Marco Ferretti** — a favor con condición — [acabado] Realizabilidad del corte junto a la vía. El suelo es un PlaneGeometry de 14000 u con GROUND_SEGS = 96 (Game.ts:1933-1934): ~146 u entre vértices. Un `aTerrRail` por vértice interpolado sobre triángulos de 146 u no puede dar un corte de 9 u ni un fundido limpio a 180–250 u, porque la distancia a una polilínea no es lineal. Además, junto a la vía lo que se ve es la cinta del terraplén (embGeo, corona ±24 u + falda), que ya lleva la distancia lateral EXACTA en uv.x para la banda de tierra. Por tanto: (1) el corte de 9 u sale del uv.x de la cinta, por fragmento; (2) el fundido lejano sale de la distancia del fragmento a la cámara (vista), no de un atributo interpolado; (3) si con eso no hace falta el atributo, D4-5 no toca Game.ts y lo libera; (4) embGeo y el plano siguen compartiendo UN programa, sin una variante por atributo ausente. Medible: máscara del arnés con 0 píxeles de parcela o 畦 a menos de 9 u del eje en las 10 poses de cabina, y 0 píxeles de parcela más allá de 250 u. Además (presupuesto/acabado): retícula en highp; el `__frameDiff` de moiré se mide también en una pose del anillo con |x| o |z| > 3000 u, por la precisión. El p95 de escritorio en nara ≤ +5 % lo suscribo; el suelo es la mayor superficie de pantalla, así que el veredicto es la sonda de mediodía del iPhone.
- **Yui Sakamoto** — a favor con condición — [lectura ferroviaria (suelo para el balasto; la cifra ya está en el acta) y acabado (que el 田んぼ no flote gris)] Las dos ya escritas me valen. Añado una que protege lo que el paquete enseña: el agua del 田んぼ en primavera se tiñe con el horizonte DESPUÉS de la misma conversión que hace la niebla, y la condición de ΔE ≤ 3 con la banda de niebla se mide también a media distancia (60–120 u) como ΔE ≥ 8 frente al terreno de al lado. Así la parcela converge a la niebla lejos, pero cerca se lee como agua y no como el mismo tapete. Se mide con el arnés en takayama-cab-day-4x3 a las 10:30, muestreando parcelas de agua y terreno vecino en esa banda de distancia.
- **Diego Reyes** — a favor
- **Haruto Endo** — a favor con condición — [lectura ferroviaria (nada cruza la vía fuera de un 踏切)] Las líneas de 畦 y las juntas de solar PERPENDICULARES a la vía no pueden quedar alineadas a ambos lados: entre una línea perpendicular izquierda y la derecha más cercana hay ≥ 6 u de desfase a lo largo de la vía. Así ninguna se lee como un camino que cruza el carril. Además, 0 líneas de parcela a menos de 30 u del centro del 踏切: un uniform vec2 con su posición, sin variante nueva de programa. Se mide en test/terrainArt.test.ts con parcelAt sobre el anillo entero y el punto del 踏切. No toca la orientación ni el tamaño de las parcelas, ni el espejo de cielo del 田んぼ.
- **Lena Vogt** — a favor
- **Sam Okafor** — a favor

## Encuadre

DECISIÓN: opción del jugador con la CLÁSICA por defecto. Los siete votaron exactamente esto, así que no hay nada que arbitrar en el mecanismo. Aiko, Yui, Diego y Lena dejaron escrito que preferirían la amplia por defecto. Marco y Sam no firman fijarla, porque el 68° en 4:3/16:10 lo aprobó Rubén y la amplia no tiene ninguna medida en teléfono. La regla 4 pide a los siete para fijarla, así que el defecto lo decide Rubén.

MECANISMO (encargo en D4-1):
- La vista amplia, completa, con el fusible `?cabview=classic|wide`.
- «Vista de cabina: clásica / amplia» en Pausa:
  - en ja 「運転台視点：標準／ワイド」, sin クラシック;
  - también en el build de tienda;
  - se guarda en `yamanote-cab-view` vía storage.ts y se aplica en caliente con un evento propio, sin setSize.
- `?canon` ignora la preferencia; `?frame=legacy` gana a todo.
- La vista efectiva y su origen viajan siempre en el PerfLog y en data-frame.
- El estado vive en `src/game/cabView.ts`; framing.ts sigue siendo puro.

ENCUADRE EXACTO de la amplia. Se deriva y lo fija test/framing.test.ts.
- El ojo y las cotas no se mueven: EYE_Y 3,15, EYE_BEHIND_NOSE 0,7, WINDSCREEN, CAB_SIDE_WINDOW. El tren por fuera queda idéntico.
- 4:3 y 16:10 (aspecto ≤ 1,6), en tangentes desde el ojo:
  - arriba = CAB_FRAMING.glassTop + 0,03. El labio del parasol queda como marco oscuro continuo: el + 0,03 no puede bajar a 0;
  - abajo = la tangente más baja de CAB_INSTRUMENT_EXTENT − 0,03 (el bisel del 速度計);
  - horizontal ≥ el extremo exterior del testigo 戸締 con su leyenda + 0,03;
  - se toma la lente más cerrada que cumpla las tres;
  - el desplazamiento va por setViewOffset, sin inclinar (verticales verticales, horizonte plano), con tope de 0,45 NDC.
  - Esperado: 4:3 ≈ 56–57° vertical (manda el 戸締), 16:10 ≈ 51–53°, cabecera ≤ 15 % y luna ≥ 52 % de la altura en 4:3.
- Apaisado (de 16:9 a 19,5:9): bestShift sobre los rects reales del HUD y la safe-area, con clearCore 0,70 en la amplia (0,72 en la clásica, como hoy), marginPx 6, suelo de 48° y la restricción de instrumentos. Se toma la más cerrada de las dos soluciones.
- Retrato, exterior y CCTV: diff de píxeles 0.

NUNCA SALE DEL CUADRO, en ningún formato ni vista (≥ 95 % dentro, ≥ 2 % de margen y fuera del HUD donde hoy lo está):
- el bisel entero del 速度計;
- el manómetro BC/MR;
- los testigos 戸締/ATS/非常 con su leyenda;
- el 次は/NEXT;
- el agente del punto de parada, de 60 a 3 m;
- los carteles 500/250/100 y el 踏切, de 150 a 15 u, donde la clásica ya lo cumple; donde no, la amplia no lo empeora.
Pueden recortarse el 時刻表, los mangos y la parte alta de la cabecera.

Formatos obligatorios del test: 640×480, 1280×800, 800×370, 667×375, y 844×390 y 852×393 con safe-area 59/0/59/21.

PARA RUBÉN:
- La prueba a ciegas se corre con `?canon&cabview=classic` y con `?canon&cabview=wide`. Si se puede correr, también una tercera con las poses de cabina a 844×390 con HUD (la pidió Lena); si no se corre, se dice «no medido».
- Primera línea del ntfy: «Por defecto: clásica ×A. Con Pausa → Vista de cabina → amplia: ×B».
- Enlace directo `…/tokyo-loop/?cabview=wide`, para compararla en Safari sin tocar su preferencia.
- ×B nunca se suma a la cifra de cabecera.
- Se le RECOMIENDA la amplia como defecto solo si se cumplen las cuatro condiciones:
  - B supera a A en ≥ +3 en la mediana de las cuatro poses 4:3;
  - la amplia pasa todas las puertas de D4-1, 667×375 incluido;
  - las dos sondas del iPhone se corrieron con cabview=wide;
  - y pasaron.
  Sin las sondas, se le dan los números sin recomendación.
- Se le dice honestamente que en su teléfono apaisado con HUD la diferencia es menor que en 4:3.
- Cambiar el defecto son dos constantes: GFX_DEFAULTS.cabView y el fallback de readEnumPref en cabView.ts.

Votos sobre el encuadre:

- **Aiko Tanabe — Dirección creativa e inmersión** — opción del jugador, clásica por defecto: Firmo el mecanismo: la clásica por defecto y la amplia a un toque en Pausa. No firmo sin decir que sigo pensando que la amplia debería ser el defecto. El ×4 se mide sobre el defecto, y es la palanca que multiplica todo lo demás en las cuatro poses 4:3. Aun así, la regla 4 pide a los siete y Marco no firma, y no voy a bloquear el consenso por esto. Se mantiene mi recomendación a Rubén: si la corrida amplia gana a la clásica por ≥ +3 en la mediana de las cuatro 4:3 y pasa todas las puertas de D4-1, el equipo le recomienda la amplia por defecto.

ENCUADRE EXACTO de la amplia. Se deriva y lo fija test/framing.test.ts.
- Ojo y cotas inmóviles: EYE_Y 3,15, EYE_BEHIND_NOSE 0,7, WINDSCREEN y CAB_SIDE_WINDOW. Ni el ojo ni el pupitre se mueven.
- 4:3 y 16:10, en tangentes:
  - arriba = CAB_FRAMING.glassTop + 0,03. El labio del parasol se queda visible, ≥ 3 % de la altura, porque la cabina sigue siendo identidad, no se borra.
  - abajo = el bisel inferior del 速度計 − 0,03. Es la tangente más baja obligatoria; en la captura 4:3 está a ~452/480.
  - horizontal ≥ el extremo exterior del testigo 戸締 con su leyenda + 0,03.
  - Se toma la lente más cerrada que cumpla las tres. El desplazamiento va por setViewOffset (sin inclinar), con tope de 0,45.
  - En 4:3 manda el testigo 戸締 en horizontal. Mi cuenta sobre la captura: el testigo está a ~245 px del centro sobre 320, así que el zoom es ~×1,25, la luna pasa de ~41 % a ~51–52 % de la altura y la lente vertical queda en ~56°. Coincide con el acta.
- Apaisado con HUD: el solver sobre los rects reales del HUD y la safe-area, clearCore 0,70 y suelo de 48°.
- Retrato, exterior y CCTV: diff de píxeles 0.
- Nunca fuera del cuadro, en ningún formato: el bisel entero del 速度計, el manómetro BC/MR, los testigos 戸締/ATS/非常 con su leyenda, el 次は/NEXT y el agente del punto de parada de 60 a 3 m. Pueden recortarse el 時刻表, los mangos y la parte alta de la cabecera.

Para el ntfy:
- Además de «Pausa → Vista de cabina → amplia», darle a Rubén el enlace directo `…/tokyo-loop/?cabview=wide`, para que en Safari (fuera de la PWA) compare las dos vistas sin tocar su preferencia.
- Decirle con honestidad que en su teléfono apaisado con HUD la diferencia es menor que en 4:3, porque el solver ya cierra la lente.
- **Marco Ferretti** — opción del jugador, clásica por defecto: El mecanismo me vale: fusible ?cabview, opción en Pausa guardada en yamanote-cab-view vía storage.ts, ?canon ignora la preferencia y ?frame=legacy gana a todo. Mantengo que no lo firmo como defecto. El 68° en 4:3/16:10 lo aprobó Rubén, y además la amplia no tiene ninguna medida de GPU en teléfono: pasa a mundo con terreno y fachada caros un ~12 % del cuadro que hoy es cabina unlit, y lo hace a la vez que suben D4-2, D4-3 y D4-5.

Encuadre exacto:
- Ojo y cotas inmóviles (EYE_Y 3,15, EYE_BEHIND_NOSE 0,7, WINDSCREEN, CAB_SIDE_WINDOW).
- En 4:3/16:10, la lente sale en tangentes por test desde CAB_INSTRUMENT_EXTENT: arriba glassTop + 0,03; abajo el instrumento obligatorio más bajo − 0,03; en horizontal, el testigo 戸締 + 0,03. Se toma la más cerrada que cumpla, con setViewOffset sin inclinar y tope de 0,45 NDC.
- En apaisado con HUD: el solver sobre los rects reales del HUD, clearCore 0,70 y suelo de 48°.
- Retrato, exterior y CCTV: diff 0.
- Nunca fuera del cuadro: 速度計, BC/MR, 戸締/ATS/非常 con su leyenda, 次は/NEXT y el agente de parada de 60 a 3 m.

La recomendación de defecto que se le dé a Rubén va con la prueba a ciegas Y con las dos sondas del iPhone corridas con cabview=wide.
- **Yui Sakamoto** — opción del jugador, clásica por defecto: El mecanismo me vale. Sostuve la amplia por defecto y dije que, si uno no firma, me quedo con la clásica: Marco no firma, así que clásica por defecto, amplia a un toque en Pausa y dos números separados para Rubén. Suscribo la recomendación de Aiko: si la amplia gana ≥ +3 en las cuatro poses 4:3 y pasa sus puertas, se le recomienda como defecto.

Encuadre exacto, tal como está en el acta y derivado en tangentes, sin mover el ojo:
- Arriba, glassTop + 0,03: queda solo el labio del parasol, ≤ 15 % del cuadro en 4:3.
- Abajo, la tangente más baja de los instrumentos obligatorios − 0,03.
- En horizontal, el testigo 戸締 + 0,03.
- Corrimiento con setViewOffset, sin inclinar: verticales verticales y horizonte plano.
- Tope de 0,45 NDC en la amplia y 0,3 en la clásica.
- 4:3 ≈ 56–57° y 16:10 ≈ 51–53°. En el apaisado con HUD, el solver sobre los rects reales con clearCore 0,70 y suelo de 48°.

Nunca sale del cuadro, en ningún formato: el bisel entero del 速度計, el BC/MR, 戸締/ATS/非常 con su leyenda, el 次は/NEXT y el agente de parada de 60 a 3 m. Se pueden recortar el 時刻表, los mangos y la cabecera.

Desde paleta y jerarquía, una cosa: el labio del parasol que queda arriba debe seguir viéndose como un marco oscuro y continuo, no como una raya. Es lo que mantiene la jerarquía «cabina enmarca mundo». Lo garantiza el + 0,03 sobre glassTop, que no debe bajar a 0.
- **Diego Reyes** — opción del jugador, clásica por defecto: Firmo el mecanismo tal como está: la vista amplia completa, el fusible ?cabview, la opción en Pausa guardada en yamanote-cab-view y aplicada en caliente, ?canon ignora la preferencia y ?frame=legacy gana a todo. Por defecto, la clásica. Mantengo lo que dije: yo votaría la amplia por defecto, pero si uno de los siete no la firma me quedo con la clásica, y Marco y producción no la firman. La regla de Aiko me vale como recomendación a Rubén: si la amplia gana ≥ +3 en las cuatro poses 4:3 y pasa sus puertas, se le recomienda como defecto.

El encuadre exacto es el del acta, derivado y no elegido:
- Ojo, WINDSCREEN y CAB_SIDE_WINDOW sin mover.
- Borde superior: glassTop + 0,03.
- Borde inferior: la tangente más baja de los instrumentos obligatorios − 0,03.
- Horizontal: ≥ extremo del testigo 戸締 + 0,03.
- Desplazamiento con setViewOffset, tope 0,45.
- Valores esperados: 4:3 ≈ 56–57° y 16:10 ≈ 51–53°.
- Apaisado con HUD: rects reales, clearCore 0,70 y suelo de 48°.
- Retrato, exterior y CCTV: idénticos.

Lo que no puede salir nunca del cuadro, en ningún formato:
- el bisel del 速度計 y el BC/MR;
- los testigos 戸締/ATS/非常 con su leyenda;
- el 次は/NEXT;
- el agente de parada, de 60 a 3 m.
Todo con ≥ 95 % dentro y ≥ 2 % de margen. Ese margen era mi propuesta y está recogido.

Desde sonido y sincronía añado una puerta para personas, que no bloquea. La lente más cerrada reduce el flujo óptico lateral, mientras que el golpe de junta de carril y el rodar siguen atados a la velocidad real. A 80 km/h en la amplia hay que oír y ver la misma velocidad: si el sonido «corre más» que la imagen, se apunta para la tanda siguiente. No se toca el audio aquí.
- **Haruto Endo** — opción del jugador, clásica por defecto: Firmo el mecanismo tal como está en el acta, y con eso queda cerrada mi propuesta truncada. Hay que construir completa la vista amplia, como opción en Pausa y con fusible `?cabview=`. La clásica va por defecto. La prueba a ciegas se corre dos veces y los dos números van en la primera línea del ntfy. Suscribo la recomendación de Aiko: si la amplia gana ≥ +3 en las cuatro poses 4:3 y pasa sus puertas, el equipo le recomienda a Rubén que sea el defecto.

No voto fijar la amplia por defecto. Ya lo dije en mi propuesta: cambia qué instrumentos ve el maquinista, y eso lo decide Rubén.

El encuadre exacto es el del acta, y lo firmo:
- El ojo no se mueve (EYE_Y 3,15, EYE_BEHIND_NOSE 0,7).
- Recorte en tangentes con setViewOffset, sin inclinar la cámara: las verticales siguen verticales y el horizonte plano. En una cabina japonesa eso es lo que da la lectura de vía.
- Borde superior: glassTop + 0,03. Borde inferior: el instrumento obligatorio más bajo − 0,03.
- Horizontal ≥ el testigo 戸締 + 0,03. Tope de 0,45 NDC.
- En el apaisado, el solver sobre los rects reales del HUD con clearCore 0,70 y suelo de 48°.

Lo que nunca sale del cuadro, en ningún formato:
- 速度計 entero, manómetro BC/MR, testigos 戸締/ATS/非常 con su leyenda y 次は/NEXT;
- el agente del punto de parada de 60 m a 3 m;
- y, con mi condición, los carteles 500/250/100 y el 踏切 de 150 a 15 u.

Se pueden recortar el 時刻表 y los mangos.

La etiqueta japonesa 「運転台視点：標準／ワイド」 es correcta y natural. No usar 「クラシック」.
- **Lena Vogt** — opción del jugador, clásica por defecto: Firmo el mecanismo: la vista amplia completa, el fusible ?cabview y la opción del jugador en Pausa, con la clásica por defecto. Mis argumentos van, en realidad, hacia la amplia por defecto. El encargo dice «tener éxito en iOS y Google Play», y casi ningún jugador abre las opciones de Pausa: lo que juzgan la tienda y el jugador es el defecto. Pero Marco no firma el cambio de defecto y la regla 4 exige a los siete, así que no rompo el consenso por mi cuenta. La opción del jugador sí vale por sí misma: cubre a quien prefiere ver los instrumentos grandes y a quien prefiere ver más mundo.

ENCUADRE EXACTO. Acepto el del acta (no se mueve el ojo, tangentes, solo el labio del parasol arriba, tope de 0,45, clearCore 0,70 y suelo de 48°), con tres precisiones:
(a) Los formatos obligatorios del test incluyen 667×375 sin safe-area, además de 640×480, 1280×800, 800×370, 844×390 y 852×393 con 59/0/59/21.
(b) En ningún formato y en ninguna vista pueden salir del cuadro, ni quedar bajo un rect del HUD:
- el bisel entero del 速度計;
- el manómetro BC/MR;
- los testigos 戸締/ATS/非常 con su leyenda;
- el 次は/NEXT.
Lo que no se puede tapar en ningún caso es el agente del punto de parada, de 60 m a 3 m antes de la parada. El 時刻表 y los mangos de las palancas pueden recortarse.
(c) En retrato no cambia nada.

Para Rubén pido que el ntfy dé TRES números y no dos: clásica, amplia y la amplia a tamaño de teléfono (844×390 con HUD), porque es donde se juega y donde más cambia. La recomendación de Aiko (si la amplia gana por ≥ +3 en las 4:3, se le recomienda como defecto) la suscribo, y le añado que la amplia pase también mis puertas de 667×375.
- **Sam Okafor** — opción del jugador, clásica por defecto: Firmo el mecanismo tal como lo redacté y mantengo la clásica por defecto. El encargo literal pide «×4, de acuerdo todo el equipo», no que el equipo cambie el encuadre que aprobó Rubén. Un número de cabecera que depende de una decisión suya que no ha tomado no es un número honesto de RC. Defino el encuadre exacto como está en el acta, derivado en tangentes y fijado por test/framing.test.ts:
- Ojo y cotas: no se mueven.
- Arriba: glassTop + 0,03.
- Abajo: la tangente más baja de los instrumentos obligatorios − 0,03.
- Horizontal: ≥ extremo del testigo 戸締 + 0,03.
- Desplazamiento: setViewOffset con tope de 0,45.
- Apaisado con HUD: clearCore 0,70 sobre los rects reales y suelo de 48°.
- Retrato, exterior y CCTV: idénticos.
- Nunca salen del cuadro: el bisel del 速度計, BC/MR, 戸締/ATS/非常 con su leyenda, NEXT y el agente de parada de 60 a 3 m.

Dos requisitos de verdad del release. Primero, el ntfy da los dos números separados, «por defecto: clásica ×A; con Pausa → amplia: ×B», y el ×B no se suma nunca a la cifra de cabecera. Segundo, la vista efectiva viaja en el PerfLog y en data-frame (es mi condición en D4-1); sin eso, una sonda en la PWA instalada con «amplia» no se puede atribuir. Queda anotada la recomendación de Aiko: si B supera a A en ≥ +3 en las cuatro poses 4:3 y pasa sus puertas, se recomienda la amplia por defecto. Cambiarlo son dos constantes, y lo decide Rubén.

## Libro de cuentas

MARGEN DE PARTIDA (MATERIAL §6, contra la candidata publicada):
- Draws: 8–10 de día y 4–6 de noche.
- Triángulos: ≈ 116k de margen, de los que esta RC ya usó +6k a +22k; quedan ≈ 94k en la peor pose.
- Pase de sombra: 19/20 draws y 64,4/70k tri, sin margen.
- Texturas: +0,42 MiB usados.
- Programas: 0 de margen.
- Cabina: 20/20 draws, 3.288/3.500 tri, 10/10 texturas.

SUMA DE LA TANDA:
- DRAWS: D4-1 0 + D4-2 0 (tolerancia +1, que se arregla subdividiendo el pool) + D4-3 0 + D4-4 ≤ +2 + D4-5 0 = ≤ +2, y +3 en el peor caso. Tope integrado: ≤ +3 de día y de noche. Quedan ≥ 5 de día y ≥ 1 de noche. Por eso la geometría de arrozales (+4) es plan B y no cabe.
- TRIÁNGULOS, medidos como dibujados por frame (renderer.info.render.triangles en la peor de las 66 poses, no por frustum estimado): D4-2 ≤ +6,5k + D4-4 ≤ 40k (casas ≤ 15k) = tope medido ≤ +48k. Cabe en los ≈ 94k libres, con ≈ 46k de reserva.
- PASE DE SOMBRA: 0 draws y 0 tri en los cinco; shadowDraws y shadowTriangles idénticos.
- TEXTURAS: 0 MiB en los cinco.
- PROGRAMAS: 0 en los cinco, como condición dura.
  - D4-3 cambia uniforms y un varying flat, sin defines: siguen 'metric-facade-v1' y '-baked'.
  - D4-4 usa makeFacadeMaterial con instanceColor (la misma clave) y makeArtMaterial('opaque').
  - D4-5 conserva terrain-plane-* y terrain-embankment-* (hoy son dos claves, y siguen siendo dos).
  - D4-1 no toca materiales.
- CABINA: sin cambio (D4-1 solo exporta una constante).
- CPU POR FRAME: 0 en los cinco. D4-1 solo en resize o cambio de vista, sin setSize.
- MEMORIA: D4-1, 10 cambios de vista sin crecimiento de programas, geometrías ni texturas.
- FRAGMENTOS (lo único que sube sin medida en el teléfono). Topes de escritorio intercalados ×3:
  - D4-1 ≤ +6 % en cabina a mediodía;
  - D4-2 ≤ +15 %;
  - D4-3 ≤ +8 % y ≤ 8 ALU/px;
  - D4-5 ≤ +5 % y ≤ 30 ALU/px;
  - conjunto en dotonbori-cab-night y nagoya-cab-day ≤ +20 % frente a todos los fusibles apagados.
- Ningún «×4» ni recomendación de la amplia sin las dos sondas del iPhone (nocturna y de mediodía), corridas con el defecto y con cabview=wide.

ESCALERA C2 si una sonda suspende: facadefam=off → fabrictall=off → parcels=off → nearrow=off → la de siempre (sky=lite → terrain=lite/groundtone=off → air=legacy → ?dpr= → frame=legacy). cabview no es un peldaño.

EXCLUSIVIDAD DE FICHEROS, comprobada:
- D4-1: framing.ts, cabView.ts (nuevo), CabInterior.ts (un export), WindshieldFX.ts, UI.ts (Pausa), i18n en/ja/es, PerfLog.ts, Game.ts (listener y línea 1024), y tests framing, cabView y perfLog.
- D4-2: cityFabricLayout.ts, cityFabric.ts, fabricContract.ts y cityFabric*.test.
- D4-3: facadeShader.ts, facadeLayout.ts, City.ts, ArtPass021.ts y tests facadeLayout/facadeKanban.
- D4-4: nearRowLayout.ts, nearRow.ts, Scenery.ts (una llamada) y nearRow.test.
- D4-5: terrainMaterial.ts, terrainArt.ts y terrainArt.test.
- INTEGRADOR (commit 0): gfxFlags.ts y gfxFlags.test.ts (los cinco fusibles), Rng.ts (el flujo 'near-row') y cityFabricTypes.ts (`podium?`).
Nadie toca Trackside.ts ni streetLayout.ts. Game.ts lo comparten D4-1 y las 2 líneas de D2-5, en regiones distintas: fusión manual.

ORDEN DE MERGE: commit 0 → D4-5 → D4-3 → D4-2 → re-validar D2-5 → D4-4 → D4-1. Al final, re-captura de worldReferences.ts y de las 66 poses.

## Fusibles nuevos

| Parámetro | Campo | Valores | Paquete |
|---|---|---|---|
| `?cabview=classic|wide` | `GfxFlags.cabView` | Por defecto 'classic' (la lente de hoy exacta). 'wide' es la vista amplia. Gana a la preferencia 'yamanote-cab-view' y no se guarda. `?canon` sin cabview da classic, y `?frame=legacy` gana a los dos. No es un peldaño de la escalera C2: es la decisión de Rubén. | D4-1 |
| `?fabrictall=off` | `GfxFlags.fabricTall` | Por defecto true: bajo + torre, pared en el flanco contrario, fila 2 alta y energía nocturna 0,6/0,96. Off devuelve exactos las bandas, el plan, la energía 0,22/0,9 y el estructural y semántico de hoy. `?fabric=off` sigue quitando todo el tejido. | D4-2 |
| `?facadefam=off` | `GfxFlags.facadeFamilies` | Por defecto true: familias de acabado en volúmenes de más de 2 plantas, kanban con valor propio y uFacKanbanNight 1,6–2,2 en youth/downtown, más las ventanas de Susukino. Off devuelve exactos el clamp 0,92–1,08 y los kanban de hoy (diff 0). `?facade=legacy` sigue existiendo y gana. | D4-3 |
| `?nearrow=off` | `GfxFlags.nearRow` | Por defecto true (la franja de valla). Off: no se construye y el semántico es el de hoy. | D4-4 |
| `?parcels=off` | `GfxFlags.parcels` | Por defecto true (parcelas en el sombreador del terreno). Off: el suelo de hoy, con diff de píxeles 0. | D4-5 |

## Para Rubén

- Primera línea del ntfy: «Por defecto: vista clásica, ×A. Con Pausa → Vista de cabina → amplia: ×B», más el enlace `…/tokyo-loop/?cabview=wide` para compararlas en Safari. Los siete firmaron la clásica por defecto. Cuatro (Aiko, Yui, Diego y Lena) preferirían la amplia, pero la regla pide a los siete y Marco y producción no la firman. Se te recomienda la amplia por defecto solo si se cumplen las tres cosas: gana por ≥ +3 en las cuatro poses 4:3, pasa sus puertas y pasa las dos sondas del iPhone. Cambiarla son dos constantes.
- El «×4» no aparece en ningún texto ni pantalla hasta tener las cuatro lecturas del acta, los vetos limpios, el presupuesto y las dos sondas del iPhone pasadas. Hoy no ha corrido ninguna sonda de teléfono, y esta tanda sube los fragmentos: más fachada, más suelo trabajado y, en la amplia, más mundo en el cuadro.
- Condiciones de neutralidad retiradas o reescritas como daño. Las de tandas anteriores:
- 'energía neutra por malla ±2 %';
- 'el rótulo iguala el valor de su fachada' y 'nunca más saliente que la ventana';
- 'luma ±3 %' y 'noche intacta ≤ +10 %';
- 'contraste del asfalto 0,08–0,20' y 'clamp de tinte ±8 %';
- los techos de altura de D2-2, la franja de 7–15 u, 'nada en tramo quiet', SUE-3/C13 y la parte de VEG-3 sobre setos.
En esta acta, además: la luna nocturna ≤ 0,5× la de mediodía pasa a ser un dato publicado y no bloquea; «quemado» significa blanco (tres canales ≥ 250), no saturado; el suelo del 駅名標 es un contraste de 2:1 contra su anillo, no «el mayor Weber del rectángulo»; el moiré se compara con una referencia sin aliasing, no con el suelo liso de hoy.
- Se mantienen todos tus vetos: tone mapper, DPR adaptativo, detección de dispositivo, cadencia de sombras, capa alta de nubes, señales encendidas y catenaria. Se mantiene también la sombra del tejido, porque el pase de sombra no tiene margen.
- Kioto sigue bajo por dirección de arte. Susukino y Nishiki, las estaciones de autor, solo suben a ~12: doblarlas pide fachadas con relieve hechas a mano, que son la tanda siguiente.
- Un defecto anterior a esta tanda que señala Haruto: en nagoya-cab-night hay un halo verde de farola a la altura de una señal. Con más energía nocturna competirá más. El integrador mide su ΔE frente al verde de señal; si no llega a 15, se vira a blanco cálido o sodio en la tanda siguiente (su fichero está ocupado por D2-5).
- Las dos condiciones de realizabilidad que más cambian el plan, por si lo lees en el código: D4-5 ya no toca Game.ts (el plano tiene vértices cada 146 u y la distancia exacta a la vía ya vive en la cinta del terraplén), y el bajo y la torre del mismo lote se reconocen como tejido por un canal de color que exige que la energía youth no llegue a 1,0, así que queda en 0,96.

## Fuera de alcance, y condiciones que no se admitieron

- CONDICIÓN NO ADMITIDA: «la luma media de la luna a las 22:00 ≤ 0,5 × la de las 13:00» como puerta bloqueante (acta, D4-2 y D4-3; la mantenían Marco, Yui y Diego). No protege ninguno de los cinco daños: el deslumbramiento ya lo cubren los instrumentos y el HUD a ≥ 4,5:1 y el techo de blanco quemado. Queda como dato publicado (Aiko).
- CONDICIÓN NO ADMITIDA: «≤ 1 % de los píxeles de la luna con UN canal a 255» (acta). Penaliza la saturación del neón, no el deslumbramiento. Se sustituye por «los TRES canales ≥ 250» (Yui).
- CONDICIÓN NO ADMITIDA: «el 駅名標 conserva el mayor contraste de Weber de todo un rectángulo 3×» (acta, D4-3). De noche un kanban encendido sobre negro la rompería por definición y obligaría a apagar el neón de las poses reclamadas. Se sustituye por la métrica única de Aiko: anillo de su propio alto ≥ mín(2:1, hoy), y ningún emisor dentro del tablero ampliado 1×.
- CONDICIÓN NO ADMITIDA: «ΔE2000 ≥ 15 del BLANCO de señal aplicado al albedo diurno de las familias» (acta, D4-3). Prohibía por construcción el hormigón blanco y el cristal de Fukuoka. Se acota a emisiones y kanban, y al albedo bajo y cercano frente a rojo, verde y amarillo (Yui).
- CONDICIÓN NO ADMITIDA: «__frameDiff ≤ 1,15× el de hoy» para el moiré de D4-5 (acta). Hoy el suelo es liso, así que suspendería cualquier parcela legítima. Se sustituye por la comparación con una referencia SSAA 4× del mismo build (Aiko).
- CONDICIÓN NO ADMITIDA: la parte de arnés de Diego en D4-3, «nagoya y una pose nocturna de Kioto dentro del techo de 0,5× del mediodía» (neutralidad). Se queda su test de alcance: multiplicador 1 fuera de youth y downtown, por uniform de material.
- CONDICIÓN NO ADMITIDA: la parte (1) de Sam en D4-3, «la luma de los kanban de las torres en una estación no declarada cambia ≤ el ruido entre facadefam on y off». El kanban diurno con valor propio cambia legítimamente en toda la línea, y así la regla bloquearía el paquete. Se reformula como test en node del multiplicador nocturno y de la energía por instancia.
- CONDICIÓN NO ADMITIDA: «triángulos en vista ≤ +14k» (acta y Sam, D4-4) y «≤ +2k en vista» (acta, D4-2). Contaban con un frustum que no muerde sobre pools grandes. Se sustituyen por el delta MEDIDO de triángulos dibujados en la peor pose: ≤ +6,5k (D4-2) y ≤ +48k (D4-2 + D4-4), según Marco.
- CONDICIÓN NO ADMITIDA: «embGeo y el plano siguen compartiendo UN programa» (Marco, D4-5). Es un hecho falso: hoy son dos claves, terrain-plane-* y terrain-embankment-* (terrainMaterial.ts:433). Se reformula como «las mismas claves y la misma cuenta».
- CONDICIÓN NO ADMITIDA: «ΔE ≥ 8 entre el agua y el terreno a 60–120 u» como condición (Yui, D4-5). No protege un daño: es visibilidad. Pasa a dato de apoyo de la puerta de entrada.
- CONDICIÓN NO ADMITIDA: «no descartar D4-4 si una pose queda en 12 mientras sume con D4-2» (Aiko). Contradice la regla 1, que se mide contra el build de hoy. Se publica además la medida dejando el paquete fuera sobre el build integrado, que no bloquea.
- CONDICIÓN NO ADMITIDA: el tope general de 1,2 u en la franja de valla (propuesto por Lena y Diego y retirado por ellos mismos), y su variante «≤ 1,2 u dentro de 10 u de un cartel». La sustituye el suelo de contraste del cartel con las piezas como sólidos.
- CONDICIÓN NO ADMITIDA: «Kioto centro solo 畑 y huertos, sin agua» (acta, D4-5). Es dirección de arte, no daño, y sin el atributo por vértice no se puede saber en el sombreador. Lo cubre en parte «sin agua donde el peso mineral > 0,3».
- Calle viva con audio por zonas y peatones en la fila 1 (Diego): la prueba es de imágenes y solo reclama 2–3 poses nocturnas.
- Charcos de luz de farolas y reflejo del neón en suelo mojado (Marco, Diego, Yui, Sam; lo piden los siete en nagoya-cab-night): solo 2 poses de las trece. Es la PRIMERA candidata de la tanda siguiente, con imagen y sonido de lluvia bajo el mismo fusible.
- 袖看板 salientes (Haruto): reclama 2 de las trece. D4-3 cubre la energía de los rótulos sin geometría nueva.
- 架線柱 con ビーム y 碍子, トラフ y 地上子 (Haruto): roza el veto de la catenaria y no tiene ficheros libres. Queda como candidata nombrada de la tanda siguiente.
- Gente en andenes y mobiliario: ningún paquete reclama cuatro poses a ≥ 13 con el contrato de pasajeros actual.
- Silueta lejana, perspectiva aérea, y alba y crepúsculo distinguibles (Marco, Yui, Haruto, Lena): comparten atmosphere.ts y mueven ≤ +0,5 de mediana. Tanda siguiente.
- Sombras proyectadas del tejido y oclusión de contacto: no hay margen en el pase de sombra, y el prototipo muestra que desde la cabina no se ven.
- Colinas arboladas agrandadas y cabina más clara: los prototipos no cambian la primera mirada.
- Arrozales como geometría (Aiko): plan B de D4-5; +4 draws no caben de noche junto a D4-4.
- Mover el ojo o el pupitre (Yui, Sam, Lena): cambia cotas compartidas y la cara del tren.
- Pitch de la cámara exterior por tabla (Diego): lo sustituye la pared en el flanco contrario de D4-2.
- Fachadas con relieve en Susukino y Nishiki (ArtPass021): trabajo de autor de otra tanda.
- Remates de cubierta (depósitos, aire acondicionado, carteles de azotea): necesitan geometría y triángulos fuera del margen de esta tanda.

## Estimación honesta

Con la clásica por defecto, la mediana a ciegas frente a 0.2.3 quedaría en 26–30 (×2,6–3,0), con 27 como valor central. Con la amplia, en 29–33.

Por qué no más:
- La tanda anterior reclamó ×1,3 por paquete y midió ×1,0–1,05. Aunque esta vez cada paquete se mide «a la primera mirada» y sin neutralidad, los efectos sobre una misma pose no se multiplican limpios: tres paquetes en tokyo-4x3 no dan ×2,4 sobre su 25, sino algo como ×1,3–1,5.
- Dos de las trece poses (nishiki y susukino) apenas se mueven.
- Las dos nocturnas suben de verdad, pero les falta lo que los siete piden: luz que caiga al suelo.
- La amplia solo mueve las cuatro 4:3 en la prueba de escritorio.

Lo más probable es que la tanda suba de 22 a ~27 por sí sola, que es ×1,2–1,35 sobre hoy: mejor que el ×1,2 anterior, pero no el doble.

Para llegar a 40 haría falta, además:
- la amplia como defecto (decisión de Rubén);
- la noche que ilumina el suelo (charcos de luz y reflejo mojado);
- gente y mobiliario en los andenes;
- las estaciones de autor rehechas con relieve;
- perspectiva aérea y horizonte con forma.
Eso son una o dos tandas más, y todas pasan por las sondas del iPhone, que siguen sin correr.

## Ratificación del acta final

- **Aiko Tanabe — Dirección creativa e inmersión** — ratifica — Ratifico. El acta recoge las cuatro condiciones de medida que puse para que ningún paquete se volviera a neutralizar por la puerta de atrás.

1. El 駅名標 y los carteles de vía se miden con una sola métrica en D4-2, D4-3 y D4-4: contraste de 2:1 contra un anillo de su propio alto, y ningún kanban dentro del rectángulo del tablero ampliado 1× por lado. Ya no se usa el «mayor Weber del rectángulo», que habría apagado el neón justo en Dōtonbori y Nagoya de noche.
2. La luna nocturna frente a la de mediodía queda como dato publicado y no bloquea. «Quemado» significa blanco en los tres canales.
3. El moiré de D4-5 se compara con una referencia SSAA del mismo build, no con el suelo liso de hoy.
4. Los 自販機 y el resto de la franja no tienen luz.

También se resuelven las dos cosas que señalé sin ser condiciones:
- Bajo y torre ya no salen como «dos filas»: la familia solo se aplica a volúmenes de más de 2 plantas, y el bajo queda como base comercial de un 商業ビル.
- El agua del 田んぼ tiene el cenit atenuado como paso previo al plan B.

El encuadre coincide con el mío:
- la lente más cerrada que respete glassTop + 0,03, el bisel del 速度計 − 0,03 y el testigo 戸締 + 0,03;
- setViewOffset sin inclinar;
- el labio del parasol se conserva;
- el enlace `?cabview=wide` para Rubén y la nota honesta sobre el teléfono apaisado.

Sigo prefiriendo la amplia por defecto, pero firmo el mecanismo tal como está.

Dos notas que no bloquean:
- (a) En paraRuben se dice que la amplia se recomienda si se cumplen «tres cosas»; en el encuadre son cuatro condiciones. El integrador debe usar la lista de cuatro, que separa «sondas corridas con cabview=wide» de «pasadas».
- (b) D4-4 reclama sus cuatro poses justo a 13. Si una queda en 12, pido que el integrador publique la lectura conjunta con D4-2 en tokyo y kamakura antes de descartarlo, porque son la misma calle en dos capas.
- **Marco Ferretti** — ratifica — Ratifico el acta. Todas mis condiciones de presupuesto y de realizabilidad están dentro, en algunos puntos con mejor redacción que la mía, y ninguna rebaja lo que se ve.

- D4-1. Usa un evento propio `yamanote-cabview` que llama a `applyProjection(true)`, sin `onResize` ni `setSize`. Así se cierra el riesgo que yo señalé: reasignar los framebuffers MSAA en cada cambio. Tras 10 cambios, programas y memoria deben quedar idénticos, con un espía sobre `setSize`. La lente sale de `CAB_INSTRUMENT_EXTENT` por test, y la amplia no se recomienda sin las dos sondas del iPhone corridas con `cabview=wide`. La clásica queda por defecto, como firmé.
- D4-2 y D4-4. Los triángulos se cuentan como dibujados por frame (`renderer.info.render.triangles`) en la peor de las 66 poses: ≤ +6,5k y ≤ +48k en conjunto. Caben en los ≈ 94k libres. Se mantienen el mismo pool y el mismo `tagGroup`, con el semántico idéntico en `?sectors=1/4/8`. Las casas quedan en ≤ 15k tri con la clave de programa ya compilada, y la construcción en ≤ 40 ms. El pase de sombra queda intacto y se mantiene el veto a la sombra del tejido, porque ese pase está a 19/20 draws y 64,4/70k.
- D4-3. La familia sale de `vFacadeSeed` en el vértice, como `flat`, con 0 hashes por fragmento. Siguen dos programas sin defines nuevos, y en nagoya deben verse ≥ 2 familias entre las torres baked. Además, el uniform por material sustituye al umbral sobre `fNight`, que estaba roto, y youth queda en 0,96 para conservar r − b > 0. Las dos cosas mejoran mi propuesta.
- D4-5. El corte usa `vTerrLat` en la cinta del terraplén y el fundido sale de `length(vViewPosition)`. No toca `Game.ts`, la retícula va en highp, el moiré se mide también con |x| o |z| > 3000 u y se conservan las mismas claves de programa.
- Libro de cuentas. Cierra en draws (≤ +3), triángulos, programas, texturas, cabina y pase de sombra. La escalera C2 pone los fusibles nuevos antes que los de cielo.

Hay dos cambios respecto a lo que yo firmé, y los acepto. La luna nocturna ≤ 0,5× la de mediodía pasa a ser un dato publicado y no bloquea. El techo de quemado pasa a medirse con los tres canales ≥ 250. Las dos eran neutralidad, y el daño real (instrumentos y HUD ≥ 4,5:1, sin blanco quemado) sigue protegido con umbral.

Queda un riesgo sin medir, y el acta lo reconoce: los fragmentos en el teléfono. Por eso no puede salir ni «×4» ni la recomendación de la amplia sin las dos sondas del iPhone, y así está escrito.
- **Yui Sakamoto** — ratifica — Ratifico. El acta final recoge lo que pedí para paleta y jerarquía, y ninguna condición admitida vuelve a dejar invisible un paquete.

Lo que entró:
- **Blanco quemado.** Ahora cuenta como quemado un píxel con los tres canales ≥ 250, no uno con un solo canal a 255. Con eso el cañón encendido de Dōtonbori y el kanban youth ×1,6–2,2 pueden ir saturados. La luna nocturna ≤ 0,5× la de mediodía pasa a ser un dato publicado y no bloquea.
- **ΔE2000 de D4-3.** El albedo diurno de familia solo se compara con rojo, verde y amarillo, y solo por debajo de 6 m y a menos de 20 u de la vía. El hormigón blanco y el muro cortina del cilindro de Fukuoka siguen permitidos. La emisión y los kanban mantienen el ΔE ≥ 15 completo, y ahora con deutan y protan: mejor que lo que yo pedí.
- **La familia no lee vColor.** Se elige por vFacadeSeed (flat, sin ningún hash nuevo por fragmento), y hay un test de que la energía nocturna es idéntica con facadefam on y off. Esa es la protección que pedí para el canal r−b y el plano de fila.
- **El cruce bajo y torre.** Las familias se aplican solo a volúmenes de más de 2 plantas, así que el bajo conserva el muro de distrito. La puerta humana se lee como un 商業ビル con base comercial, cuya cornisa y banda de tienda casan con el ritmo de la torre. Es exactamente mi lectura, y no hace falta tocar cityFabric.ts desde D4-3.
- **Vista amplia.** El margen de + 0,03 sobre glassTop queda escrito para que el labio del parasol siga leyéndose como marco oscuro continuo, y headerPct sale en data-frame junto a moonOnScreenPct. El ≤ 15 % y el ≥ 52 % los mide el arnés, no el ojo.

Lo que quedó más blando de lo que pedí, y lo acepto:
- En D4-5, el ΔE ≥ 8 entre el agua y el terreno a 60–120 u pasa a dato de apoyo que no bloquea, dentro de la puerta humana de «ni nieve ni charco gris». No protege un daño de la regla 2: protege que el agua se vea. La puerta de entrada (≥ 13 en takayama y nara) y la captura cruda previa ya lo cubren. Pido al integrador que lo publique junto a la captura de takayama a las 10:30.

Para la tanda siguiente, sin bloquear nada:
- **Tres planos de valor.** La perspectiva aérea vive en atmosphere.ts, fuera de esta tanda, y D4-3 cubre solo una parte con las torres oscuras contra el cielo claro.
- **Halo verde de farola en nagoya-cab-night.** Con más energía nocturna competirá más con la señal; hay que medir su ΔE contra el verde de señal como dice el acta.
- **Diego Reyes** — ratifica — Ratifico. Mis dos condiciones están en el acta con el contenido que pedí, aunque no con mi redacción literal.

1. D4-2: youth queda en 0,96 y no en 1,0. El contrato del canal r − b (≥ 0,02 en el tejido, y el marcador r > b que lee facadeShader.ts:604) queda escrito en la cabecera de cityFabric.ts y lo comprueba un test en node sobre el instanceColor real, con fabrictall activado y desactivado. El plano de fila de los lotes youth no se pierde.

2. D4-3: el refuerzo nocturno del kanban sale de un uniform por material (`uFacKanbanNight`). City.ts lo pone solo en youth y downtown, nunca con un umbral sobre fNight. Hay un test que comprueba multiplicador = 1 fuera de esos distritos con las dos tablas de FABRIC_NIGHT_ENERGY. Así no se encienden por error las torres de Nagoya ni las de Kioto.

Acepto que la luma de la luna a las 22:00 frente a la de las 13:00 pase a ser un dato publicado y no bloquee. El daño que la cifra protegía, una noche que deslumbre sobre instrumentos y señal, lo cubren ahora tres cosas:
- la restricción del multiplicador por distrito;
- el contraste ≥ 4,5:1 de instrumentos y HUD, también a 844×390;
- el techo de ≤ 1 % de blanco quemado en las cuatro combinaciones de fusibles.
Son umbrales de daño, no de neutralidad, y ninguno deja invisible un paquete.

Mi puerta para personas de D4-1 está recogida tal como la pedí: en la amplia, a 80 km/h, el sonido de juntas y rodadura no puede «correr más» que la imagen. No bloquea, y el audio no se toca en esta tanda.

Firmo el mecanismo de encuadre con la clásica por defecto. Mantengo que yo preferiría la amplia y que está bien que figure así para Rubén.

Pido que el reflejo de neón en suelo mojado, con imagen y sonido de lluvia bajo el mismo fusible, sea la primera candidata de la tanda siguiente.
- **Haruto Endo** — ratifica — Ratifico. Las cinco condiciones que puse entran en el acta como suelos ferroviarios o de señal medibles, y ninguna vuelve a dejar un paquete en la neutralidad.

- D4-1. Los carteles 500/250/100 y el 踏切 quedan enteros dentro de la luna y fuera del HUD desde 150 u hasta 15 u. Se miden con el arnés de aproximación en 4 formatos, que es uno más que los que pedí, y la amplia no acorta ese rango donde la clásica ya falla. El ojo, la ausencia de inclinación (verticales verticales, horizonte plano) y la etiqueta 「運転台視点：標準／ワイド」 sin クラシック quedan como los firmé. La clásica va por defecto y la amplia se recomienda solo con las sondas del iPhone. Me parece lo correcto, porque cambia qué instrumentos ve el maquinista.
- D4-2 y D4-3. La regla de ΔE2000 ≥ 15 frente al rojo, el verde y el amarillo de señal cubre toda emisión nocturna, ventanas incluidas. Se mide también con simulación deutan y protan, y en la franja de menos de 6 m y menos de 20 u no se admite ningún emisor rojo o verde saturado. Se comprueba sobre el plan integrado, cruzando getFabricLots() con podium. Probar las paletas por material equivale a probarlo instancia a instancia, porque cada kanban sale de la paleta de 4 colores de su material. Fuera de la franja, la saturación y la energía quedan libres, así que Dōtonbori y Nagoya pueden encenderse.
- D4-4. El suelo de contraste 2:1 de los carteles de vía, con la pieza que lo rompa desplazada o cambiada de tipo, sustituye al tope de 1,2 m. Ningún 自販機 emite en esta tanda ni lleva librea de una marca real. Esto es más estricto que lo que pedí y sigue reclamando sus cuatro poses.
- D4-5. Se exige un desfase de ≥ 6 u entre las líneas perpendiculares a uno y otro lado (filas en aparejo) y 0 líneas a menos de 30 u de cada 踏切, todo probado con parcelAt. Así nada se lee como un camino que cruza la vía fuera de un paso a nivel.
- El halo verde de farola de nagoya-cab-night queda anotado para que el integrador mida su ΔE, y se vira a blanco cálido o sodio en la tanda siguiente si no llega a 15. Me parece un trato suficiente, porque su fichero está ocupado por D2-5.

Pido que 架線柱/トラフ/地上子 y los charcos de luz consten como candidatas nombradas para la tanda siguiente. No lo pongo como condición.
- **Lena Vogt** — ratifica — Ratifico el acta. Recoge todas las condiciones de mi aspecto, y ninguna de las que entraron vuelve a dejar invisible un paquete. Las he comprobado una a una.

D4-1:
- Las dos vistas se prueban a 667×375 sin safe-area. En ese formato los instrumentos tienen que estar ≥ 95 % dentro del cuadro con ≥ 2 % de margen, y hudInCorePx tiene que ser 0 en el 70 % central.
- La opción de Pausa se mide en el DOM, en en/ja/es, a 667×375 y a 844×390. Se exige que la fila y los botones no desborden (scrollWidth ≤ clientWidth), botones de ≥ 44×44 CSS px, la opción presente en el build de tienda y el estado elegido marcado con algo más que color.
- El primer frame después de setCabView ya cumple hudInCorePx = 0.
- La amplia recorta solo el 時刻表, los mangos de las palancas y la parte alta de la cabecera. Nada recorta lo que la amplia enseña.

D4-2 y D4-3 (noche): nada parpadea. El texto del HUD y los instrumentos tienen que dar ≥ 4,5:1 también en la captura 844×390 con HUD y safe-area. Si falla, se corrige el fondo del chip y nunca se baja el tejido. El techo de blanco quemado se define como los tres canales ≥ 250, no como «saturado». La luma nocturna queda como dato publicado. Es lo que pedí al retirar mi «noche intacta ±10 %».

D4-3 (color): ΔE2000 ≥ 15 frente al rojo, el verde, el amarillo y el blanco de señal y de los testigos. Se mantiene también con simulación deutan y protan (Machado 2009, severidad 1) para todo emisor por debajo de 6 m y a menos de 40 u del eje. La comprobación sobre el plan integrado de Haruto cubre la franja de 9–10 u.

D4-4: ninguna pieza emite, 自販機 incluidos, y la paleta pasa ΔE ≥ 15 con deutan y protan. Supera lo que pedí. El tope de 1,2 u que retiré no se reintroduce.

D4-5: el agua no puede brillar de noche sin fuente (≤ 1,2× la luma del terreno de al lado) y ningún tono queda a menos de ΔE 15 del verde ni del amarillo de señal.

Dos cosas que no bloquean y que pido al integrador que no se pierdan:
1. La tercera cifra para Rubén, las poses de cabina a 844×390 con HUD, quedó como «si se puede correr». Pido que se corra: es el formato donde se juega. Si no se corre, el ntfy tiene que decir «no medido» de forma explícita.
2. Pido que la mirada independiente de la puerta 1 se repita sobre las capturas 844×390 con HUD de las poses que reclama cada paquete, y que se publique junto a la cifra de escritorio. Mi bloqueo del panel era precisamente que la tanda no se veía a tamaño de teléfono.
- **Sam Okafor** — ratifica — Ratifico. El acta recoge mis cuatro condiciones, algunas mejor redactadas que como yo las escribí, y ninguna recorta lo que enseña un paquete.

Mis condiciones, una por una:
- **D4-1.** La vista efectiva y su origen (url, pref, default o canon) viajan siempre en la cabecera del PerfLog y en data-frame. Cada corrida de la prueba a ciegas y cada sonda guardan ese campo, y el ntfy se rotula con él. Además, la línea `frame:` de Game.ts deja de ser un literal.
- **D4-2.** El canal de energía (r − b) queda escrito como contrato en cityFabric.ts. Con youth = 0,96 se corrige el agujero de mi propia redacción: con 1,0, r − b valdría 0 y el sombreador dejaría de reconocer el tejido. Se prueba en node con las dos posiciones de fabrictall, y la noche se mide en las cuatro combinaciones de fabrictall × facadefam.
- **D4-3.** El refuerzo de kanban va por un uniform por material de distrito que pone City.ts, nunca por un umbral sobre fNight. Lo sostiene un test que reproduce la decodificación del sombreador.
- **D4-4.** Su presupuesto se mide sobre la integración: ≤ +3 draws y ≤ +48k triángulos medidos en la peor pose. Es más laxo que mi +14k «en vista», pero está medido y cabe en el margen de ~94k.
- **Medición dejando un paquete fuera.** Entra como dato publicado. Me vale.

Verdad del release:
- La cifra de cabecera es la de la vista clásica, y la ×B de la amplia va siempre aparte.
- Ningún «×4» en texto ni en pantalla sin las dos sondas del iPhone.
- La escalera C2 se amplía con los cuatro fusibles nuevos, y cabview no es un peldaño.
- Los ficheros de cada paquete son exclusivos, y Game.ts lo tocan solo D4-1 y las 2 líneas de D2-5, en regiones distintas.

Una nota de redacción para el editor, que no es objeción. En «paraRuben», el primer punto dice que la amplia se recomienda si se cumplen «las tres cosas». La sección del encuadre exige cuatro, y una de ellas es que las sondas se corrieran con cabview=wide además de pasar. Conviene igualar los dos textos con la versión de cuatro condiciones, para que el ntfy no recomiende la amplia sin sondas corridas en esa vista.
