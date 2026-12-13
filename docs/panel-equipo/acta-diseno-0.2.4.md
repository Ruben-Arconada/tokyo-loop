# ACTA · Reunión de diseño de la release candidate «gráficos ×4»

Japan Loop 0.2.3 (`5fd2cbf`) · redacta Sam Okafor (producción) · 2026-11-30
Rutas relativas a ``. Capturas base: `docs/art-0.2.4/before/`.

---

## 0. Votación y lo que he comprobado antes de redactar

| Paquete | Aiko | Marco | Yui | Diego | Haruto | Lena | Sam | Media | Preferido por |
|---|---|---|---|---|---|---|---|---|---|
| 1 «Cuatro superficies» | 7 | 7 | 7,5 | 7,5 | 5,5 | 6 | 7,5 | 6,9 | Diego, Sam |
| 2 «Identidad del anillo» | 6,5 | 4 | 5 | 5,5 | 7 | 5 | 4 | 5,3 | nadie |
| 3 «Equilibrio financiado» | 7,5 | 8 | 8 | 6,5 | 7,5 | 8 | 6 | 7,4 | Aiko, Marco, Yui, Haruto, Lena |

Ningún paquete llega a 8 de los siete tal como está escrito. Se acuerda el **esqueleto del paquete 3** (financiar primero, una pieza por cada defecto del diagnóstico), con las **puertas numéricas del paquete 1** y los **tests de identidad del paquete 2**, corregido por los vetos.

Comprobado por mí leyendo código y cuatro capturas (no he ejecutado nada):

- Winding del balasto: `indices.push(a, b, c, b, d, c)` con `pl = p + n·4,2` (`src/game/Game.ts:1123-1131`). `trackside-wear` reutiliza esos índices (`Game.ts:1460`).
- Sol: `sunElevationDeg()` = sin((t−6)/12·π)·90 (`src/game/DayNightCycle.ts:303-305`); azimut `100 + t·2` (L388). Sombra: caja ±300, `far = 3000`, `bias = -0.0015` (L189-194). `ambient.color.copy(kf.skyTop)` (L410).
- Andén: 24 pools (`src/game/City.ts:407-432`); `platform-roof` SÍ tiene cableado estacional (`registerPool('roof', …)`, L582). Marquesina con `ROOF_INNER = PLATFORM_INNER − 2 = 1,0` (L49).
- Tokio tiene tres cúpulas (`City.ts:607`, `[-18, 0, 18]`); las seis torres de Nagoya son mallas sueltas de color plano 0x3d4658 (L640-655).
- Postes: ni la catenaria (`Game.ts:1486-1512`, +5,6 por la derecha, solo se entierra en trinchera) ni la línea de servicios (`src/game/Scenery.ts:1216-1243`, −9 por la izquierda) excluyen estaciones. En `tokyo-cab-day-4x3.jpg` el poste de catenaria de primer plano cae sobre la losa del andén de Ginza (puerta derecha), y en `nagoya-cab-day.jpg` hay un poste sobre el andén de Chukagai (puerta izquierda). Es compatible con el fallo, no una prueba.
- `signage.ts:10`: un único `rnd = mulberry32(0x516ea6)` para todos los makers. La textura de casas tira de `rngHouses` con una tirada condicional (`Scenery.ts:885-886`).
- `src/style.css` tiene 6 `@media` y ninguna apaisada. La escala de la palanca se crea de `MAX_NOTCH` a `MIN_NOTCH` (`src/ui/Controls.ts:53-58`) y el CSS la invierte con `column-reverse` (`style.css:617-619`): en `nagoya-cab-day.jpg` se lee EB arriba y P5 abajo, al revés que el mando.
- `data-render-info` solo existe en dev (`Game.ts:2117-2127`). `package.json` pide `three ^0.185.1`. `.github/workflows/deploy.yml` despliega en cada push a `main` (npm ci → npm test → build). La única certificación física fue a 375×761, en vertical (`docs/panel-equipo/certificacion-movil-0.2.3.md`).
- `userData.seedTable` ya se digiere en ambos fingerprints (`src/game/worldHash.ts:182` y `:350`).
- Orden real del anillo (`src/data/stations.ts:65-94`): Shinsekai → Ginza → Tokyo → Yokohama son cuatro estaciones «business» seguidas, y Kōyasan → Kanazawa → Takayama → Uji cuatro «shitamachi». Consecuencia para el kit: la familia terminal necesita 3 subvariantes de cubierta, igual que market (ver 1.3, C1).

---

## 1. Decisión

### 1.1 Forma: dos cierres y cinco trenes publicables

Todo push a `main` despliega en la PWA viva, así que no hay commits a medio hacer: cada tren es publicable y deja `worldReferences.ts` al día. La versión de cada tren la decide Rubén.

- **Cierre 1 (RC1) «Superficie, luz y encuadre»**: trenes 0 a 3. No lleva la etiqueta ×4.
- **Cierre 2 (RC2) «Estaciones y corredor»**: una familia por tren. La etiqueta ×4 solo se decide aquí.

### 1.2 Lista ordenada de ítems

**Tren 0 — Instrumentos y línea base (sin cambio visible, sin hash)**

1. **NUEVO-0** — arnés de captura determinista solo-dev y poses base guardadas en el repo con manifiesto.
2. **PRE-1 (tabla) + NUEVO-A + NUEVO-B** — tabla base en `5fd2cbf` (11 poses × 3 cámaras × 13:00 y 22:00, en apaisado) con instrumentos nuevos: pase de sombra por diferencia, programas, bytes de textura por inventario, ms de GPU con timer query, `?dpr=`.
3. **Sonda de mediodía** publicada SOLA y corrida en el iPhone sobre la imagen de 0.2.3, en apaisado, con sonido activo y ≥4 tramos Dōtonbori↔Otaru (túnel). Se repite también la nocturna en apaisado.
4. **NUEVO-C** — desacoplar el `rnd` compartido de `signage.ts:10` y `__artworkHash()` de dev.
5. **TRANSVERSAL** — calentamiento de variantes de programa antes del primer frame jugable.
6. `three` fijado a `0.185.1` exacto (y lock sincronizado con `npm install --package-lock-only`).
7. Confirmación del fallo de postes en andén: test de Node en modo `todo` y cuatro capturas.

**Tren 1 — Ahorros y vía (la imagen es la de 0.2.3 salvo balasto, sombra de contacto y la cúpula de Tokio)**

8. **PRE-1 + LUZ-2 (puntos 1-6)** — dieta de emisores, `normalBias`, caja ajustada, anclaje a texel, fundido. Cadencia solo tras `?shadowStride`, apagada.
9. **SUE-1** — balasto visible con la sección y el contraste de Haruto, más **SUE-4 en versión mínima de Diego** (oscurecer con lluvia por multiplicador de color).
10. **CAB-06 parte A** — cabina como oclusor y cúpula del cielo como último opaco.
11. **PRE-4 (a)** — distancia de dibujo = niebla, con las condiciones de Marco y de Diego.
12. **PRE-5** — rótulos bajo demanda y PMREM pequeño, con su puerta.
13. **PRE-6 (parcial)** — infraestructura de calidad estática alta/baja, de elección manual.
14. **SUE-6 (a) = VEG-6 (a) = PRE-4 (b)** — traviesas por arcos de fracción de vía. Commit propio; solo cambia el estructural.
15. **PRE-2, subconjunto de cuatro grupos** — `house-walls`, `sakura-shadow`, `hill-shadow`, `catenary-wire`. Commit propio; semántico declarado.
16. **EDI-02 (precondición de Haruto)** — Tokio pasa a dos cúpulas. Commit propio; `station-landmarks` declarado.

Cierre del tren: única re-captura de RC1, checkpoint de presupuesto y las dos sondas.

**Tren 2 — Luz, terreno, fachadas y encuadre (hash 8/8 idéntico)**

17. **CAB-01** — función única de proyección y bandera, como primer commit del tren (todo el arte se afina ya con el encuadre nuevo).
18. **LUZ-1 + PRE-6 (direccional única)** — sol con trayectoria de 35°N, re-key, hora azul, y entorno solo en metálicos si el temporizador de GPU lo avala.
19. **SUE-2** — shader de terreno, con `?terrain=lite`.
20. **EDI-01** — fachada métrica en los 6 pools y el skyline.
21. **EDI-02** — landmarks de caja con el mismo material (Nagoya, Fukuoka de piel lisa, Fushimi, Tokio).
22. **CAB-02 (mínimo apaisado + compositor)** — en tren propio «2H», con su ritual táctil.
23. **CAB-01 por defecto en apaisado** — último commit del tren.

Cierre del tren: dos sondas, primero con `?frame=legacy` y luego con la configuración que se publica.

**Tren 3 — Aire, cielo, tono y casas (hash 8/8 idéntico; solo si el tren 2 pasó sus sondas)**

24. **LUZ-3** — aire coherente.
25. **LUZ-4 (reducido)** — cúmulos con volumen y estrellas ocultas de día.
26. **SUE-3 (tonal)** — tono de suelo por distrito, por atributo de vértice.
27. **EDI-03** — casas, con dos variantes.

Cierre de RC1: dos sondas, panel parcial y decisiones de Rubén.

**RC2 — Estaciones y corredor (mueve hash; una familia por tren; solo si RC1 pasó sus dos sondas)**

28. **EST-3 (a, b, c solo en el kit) + núcleo de StationKit** y su contrato.
29. **EST-2 reducido (16 pools) + EST-1 por familias**: terminal primero (Tokyo la primera), después market, y luego urban, green, bay y youth.
30. **EST-5 (lectura de losa)** dentro del kit.
31. **VEG-4, solo «postes fuera de los andenes»**, en las dos líneas, condicionado al ítem 7.
32. **VEG-1** — corredor ferroviario, solo geometría opaca.

Cierre de RC2: re-captura por tren con diff limitado a lo declarado, tabla, dos sondas, panel completo y decisión de etiqueta.

### 1.3 Choques entre perfiles y cómo se resuelven

**C1 · StationKit (EST-1, EST-2, EST-3).** Aiko y Haruto lo exigen y no desprendible; Marco y Diego solo lo admiten como RC2 y en la forma reducida; Yui, por familias completas; yo lo vetaba en esta RC.
Resolución: entra en RC2, nunca en la iteración del re-key de luz, y por familias completas, una por tren. La etiqueta ×4 no se declara sin él. Condiciones acumuladas:
- 16 pools retirados y los 8 con cableado vivo intactos (`platform-slab`, `-safety-strip`, `-tactile-strip`, `-lamp-bodies`, `-lanterns`, `-led-strips`, `-vending`, `-hanging-signs`).
- Nunca apilado sobre la marquesina legacy; EST-3 desde la primera carcasa; Tokyo primero; viñeta de salida en todas.
- Ninguna ventana de 3 paradas consecutivas repite silueta de cubierta. Con el orden real del anillo eso obliga a 3 subvariantes en market y también en terminal: 14 siluetas, no 12.
- Tipología ferroviaria real de andén lateral, un solo color de acento, alegoría solo en el edificio de viajeros y la viñeta.
- Gálibo: 0 vértices con abs(x) < 2,2 por debajo de y = 7,2. Voladizo ≤ 4,5 u. No se hereda `ROOF_INNER`.
- LOD0 a ≥300 u (para no coincidir con el anuncio de llegada a 260 u, `Train.ts:56`), expresado en tamaño proyectado y con mallas precalentadas.
- Las dos sondas de RC1 pasadas antes de que aterrice la primera familia.

**C2 · CAB-01: orden, fusible y vara de medir.** Aiko lo quiere primero y como último fusible; Lena veta que sea fusible y que se mida solo con encuadre legacy; Marco y yo lo pedíamos el último en activarse, primer fusible y medido con encuadre viejo.
Resolución:
- Se construye el primero (ítem 17) y el arte se afina con él; el salto por defecto es el último commit del tren 2 (ítem 23).
- La bandera `?frame=legacy` existe, pero es el ÚLTIMO peldaño de la escalera. Si una sonda falla, se apagan antes, de uno en uno y repitiendo la sonda: nubes planas (`?sky=lite`), `?terrain=lite` y tono de suelo, `?air=legacy` conservando el arreglo de espacio de color, y un tope de DPR fijo más bajo (no adaptativo). Solo después, `?frame=legacy`; en ese caso cae la puerta de encuadre y se declara ×3.
- La atribución que pedíamos Marco y yo se consigue con el protocolo: cada sonda se corre dos veces, con `?frame=legacy` (mide el arte solo) y con la configuración publicada.
- Las puertas numéricas se miden en los dos encuadres. Los rectángulos se definen respecto a `CabInterior.windscreenNdc()`, no en píxeles fijos.
Marco y yo cedemos el orden de la escalera.

**C3 · CAB-02 (HUD).** Lena lo exige en forma mínima apaisada y Marco su parte de compositor; yo lo vetaba porque ya pasó panel y porque quitar el blur abarata la GPU fuera de `data-render-info`.
Resolución: entra como tren propio «2H» con su ritual (validación táctil física en iPhone con isla, safe-areas, tutorial y sondas). Las sondas de comparación del pase gráfico se corren con el blur de 0.2.3 fijado; el cambio de blur se mide aparte con su A/B (`gapMs`); la sonda de certificación final usa la configuración que se publica. Aterriza antes del ítem 23, porque con los insets de 59 px la columna izquierda entra en la luna ampliada.

**C4 · Niveles de calidad (PRE-6).** Marco y Lena los exigen estáticos y decididos antes de crear el renderer; yo vetaba los automáticos; Marco y Diego vetan el DPR adaptativo.
Resolución: dos niveles estáticos, alta y baja, de **elección manual** (menú y `?quality=`), guardados en `yamanote-quality` y aplicados al recargar. No hay detección automática: todo el mundo arranca en alta. «Baja» es la suma de las variantes lite que ya existen, con DPR fijo y sin pase de sombra; no cambia valor ni tono (regla de Yui) y figura como «no certificada». El DPR adaptativo no entra. No hay nivel «media».

**C5 · PRE-2.** Marco pide el subconjunto de emisores firme; yo lo quería condicionado al checkpoint. Yui y Haruto vetan el raíl de 4 lados.
Resolución: firme, limitado a los cuatro grupos, en commit propio con `semanticDiff` exacto y con la tabla medida antes y después. Ninguna estimación sobre el papel llega a los 70k de sombra sin él, y la re-captura de RC1 ya no es evitable por la cúpula de Tokio. Cedo la condicionalidad. El raíl no se toca, ni el resto de PRE-2.

**C6 · SUE-4.** Diego exige la versión mínima; yo vetaba SUE-4.
Resolución: entra solo la mínima, que no tiene shader, ni especular, ni charcos: tres multiplicadores de color gobernados por `wetLingerSeconds`. Trae su propia pose de comparación (fila 5 de Diego). El SUE-4 del menú sigue fuera. Cedo.

**C7 · VEG-1.** Haruto lo exige; Aiko lo hace obligatorio si la lectura de velocidad no pasa sin él; Yui lo quiere solo opaco; Marco, en commit propio; yo vetaba VEG-1 a VEG-5.
Resolución: entra en RC2, solo geometría opaca, con el material de color de vértice del kit (sin `alphaTest` y sin material lit nuevo, que eran mis dos motivos), en commit propio con diff limitado a `veg-corridor`. Cedo.

**C8 · Postes en los andenes (parte de VEG-4).** Haruto lo exige en las dos líneas; Marco lo vetaba porque el fallo estaba leído por cotas y no visto; yo lo dejaba fuera.
Resolución: en el tren 0 se confirma con test de Node y cuatro capturas. Si se confirma, entra en RC2 como arreglo de bug en commit propio, moviendo solo las instancias afectadas. Si no se confirma, no hay nada que arreglar y el test pasa solo. La reescritura de la catenaria de VEG-4 sigue vetada.

**C9 · EDI-02 en Tokio y Fukuoka.** Aiko, Yui y yo lo exigimos; Haruto lo veta tal cual.
Resolución: con sus condiciones. Tokio pierde la cúpula central (ítem 16, declarado) antes de recibir el ladrillo; la torre de Fukuoka es piel lisa con una única banda de mirador; Nagoya, torres de vidrio.

**C10 · Marcas de embarque (EST-5).** Haruto las exige en `DOOR_ZS`; yo vetaba lo que mueve hash en la losa y que un pase gráfico decida semántica de parada.
Resolución: la lectura de losa se construye como geometría del kit (como ya hacen las franjas de seguridad y táctil), sin girar losas, sin tonos por instancia y sin fundir rótulos: `platform-slab` no se mueve. Las marcas las decide Rubén antes del tren de la familia terminal; la propuesta por defecto es que entren, porque señalan dónde ya hace cola el pasaje. Si dice no, la comprobación E3 de Haruto se declara incumplida.

**C11 · Techo de 190 draws y contingencias.** Marco lo incluye en su criterio y preautoriza CAB-06 parte B; yo veto CAB-06 B y PRE-3 incluso como contingencia.
Resolución: la puerta de RC1 es la relativa (≤0,90× por pose). El techo absoluto queda como línea de vigilancia y se evalúa al cierre de RC2, cuando los 16 pools retirados lo dejan sobre el papel en 165-190. Si se supera con las sondas pasando, se declara; no se arregla con ítems vetados.

**C12 · Capa alta de LUZ-4.** Yui la daba por opcional y Aiko la contaba como primer fusible; Marco la veta.
Resolución: no entra. La puerta de nubes baja al 10 % del cielo visible (la del paquete 3), porque el 15 % se pensó con la capa alta.

**C13 · Fuente del tono de suelo (SUE-3).** Haruto lo quiere por distrito o estación, no por tier; Diego exige que salga de `AmbienceTrack` sin tabla nueva.
Resolución: campo `groundTone` en `ZoneProfile` (`src/game/zoneAmbience.ts:25`), uno por distrito, muestreado con `ambience.sample(t)`. Sin textura de tier y con 0 lecturas adicionales (Marco).

**C14 · Parche de niebla.** El lector proponía un monkey-patch del prototipo; Marco pide helper explícito.
Resolución: instalador explícito que recorre la escena antes del primer render y encadena los `onBeforeCompile` existentes, helper para materiales creados después y assert en dev.

**C15 · PRE-4 (a).** Marco lo exige; Diego lo veta tal como está escrito.
Resolución: entra con sus dos condiciones. El umbral usa el `fog.far` anterior al override del túnel, y `level-crossings` nunca se oculta a menos de 260 u ni mientras suene la campana.

**C16 · Señal de salida en la viñeta.** Haruto admite verde fijo o ninguna; Aiko y Lena vetan señales con aspecto encendido.
Resolución: ninguna señal encendida en esta RC.

**C17 · Shirakawa-gō.** Aiko pide gasshō propio; Haruto veta el gasshō como estructura de andén.
Resolución: gasshō como edificio de viajeros; la cubierta del andén conserva su tipología.

**C18 · EST-4.** Vetado por Marco, Yui y yo, y Kamakura por Haruto. No entra en ningún cierre. Argumento adicional de Aiko: con el tren parado los héroes quedan detrás del maquinista (Tokio en z = −55, Nagoya en −60 y −85), así que la viñeta de salida rinde más.

### 1.4 Trazabilidad

Donde un veto mío chocaba con un obligatorio ajeno he cedido yo (C1, C3, C5, C6, C7, C8). No he recortado ningún veto de otro perfil; los que tenían condición de levantamiento (Diego en PRE-4 a, Haruto en EDI-02, Marco en los postes) se cumplen por esa condición.

| Perfil | Obligatorios → ítem | Vetos → estado |
|---|---|---|
| Aiko | CAB-01 (17, 23, C2); LUZ-1 (18); PRE-1 + LUZ-2 y base (2, 8); LUZ-3 (24); SUE-1 (9); SUE-2 (19); EDI-01/02 (20, 21); EDI-03 (27); SUE-3 tonal (26); EST-1/2/3 reducido (28, 29); VEG-1 (32) | LUZ-6 fuera; VEG-5 fuera; SUE-3 sin líneas a <150 u; cadencia apagada; EST-2 completo no entra |
| Marco | NUEVO-A/B/C (2, 3, 4); PRE-1 + LUZ-2 (8); SUE-1 (9); arcos y PRE-4 a (11, 14); PRE-2 firme (15); PRE-5 (12); PRE-6 dos partes (13, 18); LUZ-1 y entorno en metálicos (18); CAB-06 A y cúpula (10); CAB-02 compositor (22); CAB-01 tras bandera y último por defecto (17, 23) | Cadencia, DPR adaptativo y Lambert fuera; EST-4 y EST-2 completo fuera; EST-1 solo en RC2 reducida; EDI-04/05, PRE-3, PRE-4 c, VEG-6 b, LUZ-5, LUZ-6 fuera; LUZ-4 solo reducido; VEG-2 fuera; VEG-4 solo el arreglo confirmado (C8); SUE-3 solo atributo; CAB-03/05 fuera |
| Yui | LUZ-1 (18); LUZ-2 (8); PRE-1 (8); LUZ-3 (24); LUZ-4 reducido (25); SUE-1 (9); SUE-2 (19); SUE-3 atributo (26); EDI-01/02/03 (20, 21, 27); CAB-01 (17, 23); EST-3 a+b en el kit (28) | LUZ-6, Lambert, raíl de PRE-2, parcelas de SUE-3, EST-4, VEG-2, VEG-3, LUZ-5 y CAB-03 fuera; EST-1 por familias completas |
| Diego | PRE-1 con sonido (2, 3); SUE-1 en túnel y lluvia (9); SUE-4 mínimo (9); LUZ-1 con sus tres condiciones (18); TRANSVERSAL (5) | Kit solo en RC2 con sus condiciones (C1); DPR adaptativo y cadencia fuera; PRE-4 a con sus condiciones (C15) |
| Haruto | SUE-1 con sección (9); postes (31); EST-1/2 no desprendible (28, 29); EST-5 losa (30); VEG-1 (32); EDI-01 (20); LUZ-1 a 35°N (18) | EST-4 fuera; sin alegoría en la cubierta; regla de gálibo; raíl intacto; EDI-02 con condiciones (C9); zócalo saturado solo en downtown y youth; tono por distrito (C13); sin señal encendida (C16) |
| Lena | CAB-01 (17, 23); CAB-02 mínimo (22); CAB-06 A (10); PRE-6 niveles y direccional (13, 18); SUE-1, LUZ-1, EDI-01 | CAB-01 no es fusible de rendimiento (C2); cadencia, VEG-5, VEG-2 y parcelas fuera |
| Sam | NUEVO-0 (1); PRE-1 y sonda sola (2, 3); LUZ-2 (8); SUE-1 (9); VEG-6 a (14); LUZ-1 (18); SUE-2 lite (19); EDI-01/02 (20, 21); CAB-01 tras bandera (17, 23) | PRE-3, CAB-06 B, LUZ-6, EDI-04/05, CAB-03/04/05, SUE-5, LUZ-5, EDI-06, disco solar y Venus: fuera. Cedidos: C1, C3, C5, C6, C7, C8 |

---

## 2. Qué significa «×4»

**No es un multiplicador literal.** En píxeles el techo es ×1,65 de mundo libre y ×2,3 de relación mundo/HUD (Lena); en píxeles de mundo con información, de ≈9 % a ≈25 % de la pantalla, ×2,6 (Yui). «×4» son **cuatro lecturas que hoy fallan desde la cabina y deben pasar las cuatro**, cada una con puertas numéricas absolutas, más cuatro bloques de veto. Lectura de la base: 0 de 4.

### 2.1 Protocolo

- Arnés del ítem 1, siempre `?canon`, **reloj en pausa** (el día dura 8 minutos), sin toasts ni tarjetas, salida PNG.
- Estadísticos con `gl.readPixels` en la página (los JPEG de 40 KB alteran la desviación). Luma Rec.709 en 8 bits. Rectángulos relativos a `windscreenNdc()`.
- Instrumento válido solo si dos pasadas en `5fd2cbf` dan lo mismo por rectángulo (±1 de luma).
- Formatos: 800×370 y 640×480 (continuidad con `before`); para el HUD, 852×393 con safe-area 59/0/59/21 y 667×375; no-regresión en 4:3 y vertical 390×844.
- Cada puerta se mide con `?frame=legacy` y con el encuadre publicado. El panel juzga con el publicado.

**Poses base (48 fotos y 16 clips, todas tomadas también en `5fd2cbf`):**

| Bloque | Contenido |
|---|---|
| A (13) | Las 13 de `before`, repetidas. Kamakura sin la tarjeta «El cielo es tuyo» |
| B (14) | Serie horaria en cabina, Nagoya y Takayama: 7:30, 10:30, 13:00, 16:00, 17:30, 18:45, 21:30 |
| C (4) | Takayama cabina 13:00 en verano, otoño e invierno, e invierno + ventisca 22:00 |
| D (1) | Fotograma de arranque: Tokyo parado en el marcador, 7:30, primavera |
| E (12) | Parado en andén (ojo en z = +27,5) y CCTV en Tokyo, Takayama, Fukuoka, Kamakura, Kiyomizu y Dōtonbori |
| F (3) | Kiyomizu exterior 18:45; Nagoya exterior 13:00; Tokyo cabina 16:00 |
| Postes (1) | CCTV de Ginza (puerta derecha), para el ítem 7 |
| Clips | 9 de sincronía con audio (Diego); 3 de velocidad a 40, 80 y 110 km/h entre Kanazawa y Takayama; 1 parado a las 16:00; 1 en marcha por cámara (3) |

### 2.2 Las cuatro lecturas

**Lectura 1 — ¿Qué veo? (materia, valor y encuadre). Cierra en RC1.**

| Qué debe verse | Puerta | Hoy |
|---|---|---|
| Lecho de balasto pardo-gris con hombro en las 9 cabinas de día y bajo el faro en las 2 nocturnas | Píxel entre traviesas con R−B de 8 a 40 y luma 55-95; ΔL traviesa−balasto ≥ 20; guía miel distinguible | Oliva (85,87,61); 0 de 9 |
| Sección de vía en exteriores | Balasto, talud y terreno distinguibles; coronación entre 1,15 y 1,45 veces el ancho de la caja del tren | Cabezas de traviesa sobre oliva |
| Suelo con variación | Desviación de luma ≥ 12, y ≥ 6 tras reducir 8×; luma media cerca del sol 100-135; en primavera, verde real ≥ 10 % del parabrisas en poses quiet y mid | 1,3 / 3,1 / 6,5; luma 82; 0 % |
| Fachadas con plantas contables | Muro genérico al sol ≥ 110, con desviación ≥ 18; parabrisas de Nagoya de día ≥ 110; torre de 130 u = 36-40 plantas, bloque de 14 u = 4; techo del tren = 1,2-1,35 plantas | 25-29; 73; siempre 20 filas |
| Casas con zócalo y ventanas proporcionadas | Pared de casa al sol ≥ 120 | 52-55 |
| Valor | Píxeles del parabrisas con luma ≥ 110: ≥ 55 %; oscuros (<60) entre 5 % y 18 %; parabrisas/pupitre ≥ 1,8 sin tocar la cabina; bloques 8×8 con información ≥ 60 % | 16-38 %; 24-40 %; 1,27; 39-43 % |
| Noche intacta | Nagoya y Dōtonbori en ±10 % de 63 y 59; ventanas a escala; banda grande de Dōtonbori de 13 a ≥ 18 | — |
| Encuadre en apaisado | Luna visible ≥ 38 % y mundo libre ≥ 36 %; HUD en marcha ≤ 16 %; mundo/HUD ≥ 2,2; 0 px de HUD persistente en el 70 % central de la luna | 22,2 %; ≈23,7 %; 0,94 |
| HUD utilizable | Controles ≥ 44×44 px; ningún texto < 11 px; contraste ≥ 4,5:1; escala de la palanca en el orden del mando (±3 px); sin recortes con cadenas +30 % a 667×375 | Botón de puertas ≈89×33; texto de 10 px; escala invertida |
| Test de 3 segundos (fotograma de arranque) | ≥ 5 de 7 jueces nombran sin ayuda: grava bajo la vía, plantas en los edificios y de qué lado viene el sol | — |

**Lectura 2 — ¿Dónde estoy? (identidad). La parte de estación solo puede cerrar en RC2.**

| Qué debe verse | Puerta |
|---|---|
| Capítulos | Sobre 14 recortes, la mayoría acierta ciudad densa, ciudad media, pueblo-templo o costa en ≥ 12; índice de paleta: mismo tier menos distinto tier ≥ +0,10 (hoy −0,03) |
| Suelo por zona | Color medio de Nagoya y Takayama separados ≥ 25 unidades RGB (hoy ≈6); saturación ≤ 0,15 en urban; a mitad de tramo, media de los dos distritos ±10 |
| Familia de estación (RC2) | Familia acertada en ≥ 5 de 6 parados y en ≥ 9 de 12 en CCTV monocromo; test puro: ninguna ventana de 3 paradas repite silueta |
| Estructura (RC2) | Tests de contrato: voladizo ≤ 4,5 u; gálibo; 0 postes dentro de la huella de andén ±1 u en las 30 |
| Capa ferroviaria común (RC2) | En las 12 capturas E: línea de borde, 点字 amarillo, fin de andén con valla, 駅名標 legible desde el ojo parado y, si Rubén lo aprueba, 6 marcas en `DOOR_ZS` |
| Verdad de silueta | Tokio con 2 cúpulas, torre de Fukuoka sin plantas, ningún landmark como caja lisa |
| Sin parque temático | 0 símbolos religiosos a <20 u del borde de andén; 0 marcas reales; 0 alegoría en la cubierta; acento saturado solo en downtown y youth; pilares vistos solo en tier quiet |
| Sin leer el HUD | Con la fila superior tapada, ≥ 80 % acierta tipo de zona y lado del andén |

**Lectura 3 — ¿Qué hora es? (luz y aire). Cierra en RC1.**

| Qué debe verse | Puerta | Hoy |
|---|---|---|
| Cara al sol cálida y cara en sombra fría pero legible | Razón sol/sombra entre 1,6 y 3,0 con la sombra ≥ 50 y saturación ≤ 0,30 | ≈1,0; ambas ≈26; 0,51 |
| Sombras con dirección y contacto | Giro ≥ 40° entre 10:30 y 16:00; a las 13:00 de primavera un poste de 7 u da 4-6 u de sombra, en invierno ≥ 10 u; pegadas a la base | Caen bajo el objeto |
| La hora se lee | ≥ 6 de 7 jueces ordenan la serie de 7 fotogramas; 18:45 es azul y distinta de 17:30 y 21:30 | 10:30, 13:00 y 16:00 son el mismo fotograma |
| Atardecer de Kiyomizu | Luma media ≥ 60; cálidos y fríos presentes a la vez, ≥ 12 % cada uno | 42; 0 % de fríos |
| Horizonte disuelto | Salto de luma ≤ 20 con el mismo matiz | ≈63-67 |
| Profundidad | Tercio inferior de una torre lejana ≥ 15 puntos más cerca de la niebla que el superior; bruma más cálida hacia el sol en hora dorada | Plana |
| Nubes con volumen | ≥ 10 % del cielo visible en «despejado», con cima iluminada y vientre en sombra | Motas |
| Sin quemados | Los tres canales ≥ 245 en ≤ 0,5 % del parabrisas; 0 % ≥ 250 en rectángulos de suelo, muro y andén; incluido el mediodía de invierno | 0,0 % |
| Sombras quietas | Vídeo de 10 s PARADO a las 16:00: los bordes no hierven | — |

Corrección acordada: la puerta «algún canal ≥ 250» del paquete 1 se retira, porque la base ya la incumple con el azul del cielo (0,84 % en Nagoya de día).

**Lectura 4 — ¿A qué velocidad voy? (ritmo). El corredor solo puede cerrar en RC2.**

| Qué debe verse | Puerta |
|---|---|
| La velocidad se lee fuera de la vía | Con velocímetro y tercio central tapados, ≥ 6 de 7 jueces ordenan los 3 clips |
| Corredor (RC2) | En toda cabina de día entre estaciones, 2 líneas continuas paralelas a la vía; a 300 m de la estación, ≥ 2 postes blancos de 100 u a la vista |
| Imagen estable en marcha | Entre dos frames consecutivos a 80 km/h, diferencia media de luma ≤ 3/255 en suelo a más de 150 u y en fachadas a 300-600 m |
| Sin tirón periódico | p95 ≤ 18,5 ms y ≤ 10 frames por encima de 33 ms |

### 2.3 Vetos (no puntúan; suspenden)

- **No-regresión.** ≥ 6 de 7 jueces nombran la estación del año en las cuatro; nieve neutra; Nagoya y Dōtonbori distinguibles a ciegas de noche por ≥ 5 de 7; Susukino, Nishiki y Nara no bajan y sus contratos `art021`, `art023` y `cab0212` siguen verdes; 4:3 y 16:10 conservan FOV 68.
- **Sonido (Diego).** P0: `git diff 5fd2cbf..RC -- src/audio/ src/data/paClips.ts src/data/melodies.ts public/audio/pa` vacío y las llamadas `audio.*` de `Game.ts` con el mismo disparador. P1: sus 9 filas de sincronía (portal de entrada y de salida, interior del túnel, relámpago, empieza a llover, reloj sonoro, paso a nivel, parada, zonas). P2: sondas con `muted:false`. Una lectura cuyo clip rompe una fila no puntúa.
- **Acabado (Yui).** En los pares y en un vídeo de 10 s por cámara: cero moiré o centelleo, z-fight, objetos flotando, doble cubierta, línea de corte de traviesas, banding de cielo o salto de LOD en el 60 % central. Un fallo suspende la pose.
- **Coste, determinismo y físico.** Tabla siguiente y apartado 4.

### 2.4 Cifras máximas de coste

Se miden contra la tabla base de `5fd2cbf`, **por pose y no de media**, en la misma máquina y el mismo build de dev. Ninguna cifra de emulación aparece en las notas de versión.

| Magnitud | Máximo |
|---|---|
| Draws a mediodía | ≤ 0,90× base (el techo de 190 es línea de vigilancia hasta RC2) |
| Draws de noche | Diferencia ≤ 0 |
| Triángulos | Mediodía ≤ 0,75× y ≤ 520k; noche ≤ 0,85× |
| Pase de sombra, por diferencia | ≤ 20 draws y ≤ 70k triángulos |
| Texturas por inventario de bytes | ≤ base − 30 MiB tras una vuelta si PRE-5 pasa su puerta; si PRE-5 sale, ≤ base. Nuevas ≤ 16 MiB, cada una ≤ 1024² |
| Programas | ≤ base + 6 tras la secuencia mediodía, túnel, crepúsculo, noche, invierno; planos después |
| ms de GPU en escritorio (800×370, DPR 2) | Cabina de noche ≤ 1,10× base; cabina de mediodía ≤ 1,00× base |
| Fases nuevas por frame | ≤ 0,1 ms de media; heap plano en 60 s |
| Audio | p95 de `f:audio` y suma de `a:*` ≤ base + 10 % |
| Kit por estación (RC2) | LOD0 ≤ 2 draws y ≤ 2.800 tri; LOD1 1 draw y ≤ 200 tri; 0 tras la niebla; 0 texturas, 0 luces |
| Corredor (RC2) | ≤ 4 draws y ≤ 3,5k tri en vista; 0 en el pase de sombra; 0 `alphaTest` |
| Cabina | Sigue en ≤ 20 draws, ≤ 3.500 tri, ≤ 10 texturas |

**Físico, mismo iPhone, en apaisado, con sonido:**
- Noche + ventisca + 22:00: ≥ 59 FPS, p95 ≤ 18,5 ms, ≤ 10 frames > 33 ms, programas estables, `texUploads` solo en parada.
- Mediodía despejado con `shadowFrames > 0` y ≥ 4 tramos por el túnel: mismos umbrales, y p95 no peor que la línea base de mediodía en más de 0,5 ms.
- Holgura: las dos sondas con `?dpr=2.6` en 0.2.3 y en la RC; la media de frame no sube más de un 5 %.
- Android y gama media figuran como «no medido».

### 2.5 Regla

- Una lectura pasa si cumple sus puertas en todas las poses donde aplica menos una como máximo, y ninguna pose empeora.
- Panel: pares antes/después en orden aleatorio y sin etiqueta; mediana ≥ +1 por lectura, ninguna pose con mediana negativa, y los siete con nota ≥ 8.
- Test a tamaño real (Lena): móvil en apaisado a 30 cm, 3 s por imagen, ≥ 10 observadores con 5 de fuera del equipo. «Después» gana en ≥ 90 % de los pares. La estimación de magnitud (antes = 10) se publica tal cual salga; objetivo, mediana ≥ 40.
- **×4 = 4 lecturas de 4 + vetos limpios + presupuesto + las dos sondas.** Con 3 de 4 se publica «×3» y se dice así.
- RC1 puede cerrar las lecturas 1 y 3. Se publica sin la etiqueta ×4, diciendo que quedan abiertas las 27 estaciones y el corredor.

---

## 3. Paquetes de trabajo

Los trenes son secuenciales; dentro de cada tren los paquetes corren en paralelo. Cada paquete es dueño único de las regiones que se le asignan.

### Tren 0

**WP-00 · Arnés y poses (NUEVO-0).** Sin hash.
- Ficheros: `src/dev/captureHarness.ts` (nuevo); bloque dev de `src/main.ts` (junto a L100-116); `docs/rc/base-5fd2cbf/` (PNG y `manifest.json`).
- Pasos: parámetros de estación, distancia, cámara, hora, estación del año, clima, pausa (`dayNight.paused`, `DayNightCycle.ts:181`) y `hud=off`; oculta toasts y hint-card; estadísticos por rectángulo con `gl.readPixels`. Absorbe los scripts de medida de Aiko, Yui, Lena y míos del scratchpad.
- Hecho: `?canon&checkWorld` 8/8 idéntico; dos pasadas con ±1 de luma; 48 fotos y 16 clips con manifiesto.

**WP-01 · Instrumentos y tabla base (PRE-1 tabla, NUEVO-A, NUEVO-B).** Sin hash.
- Ficheros: `Game.ts:2117-2127` (bloque `data-render-info`) y `Game.ts:331` (`?dpr=`); `src/dev/gpuTimer.ts` y `src/dev/textureInventory.ts` (nuevos); `src/game/PerfLog.ts` (cabecera con `muted`, encuadre, calidad y banderas; se sube la versión del formato; `shadowPass` NO cambia de significado); `package.json` y lock (three exacto); `docs/rc/tabla-base.md`.
- Hecho: tabla de 11 poses × 3 cámaras × 2 horas con draws, triángulos, sombra por diferencia, programas, MiB y ms de GPU; p95 de `f:audio` anotado.

**WP-02 · Sonda de mediodía.** Sin hash.
- Ficheros: `src/game/probePlan.ts`, `test/probePlan.test.ts`, botón de sonda en `src/ui/UI.ts`.
- Pasos: mediodía despejado, cabina, con ≥ 4 tramos Dōtonbori↔Otaru y segmentos por lugar y mitad térmica.
- Hecho: publicada sola; corrida en el iPhone en apaisado sobre 0.2.3, junto con la nocturna en apaisado.

**WP-03 · Artwork desacoplado (NUEVO-C).** Sin hash.
- Ficheros: solo `src/game/signage.ts`, más `__artworkHash()` en el bloque dev de `main.ts`.
- Pasos: cada maker recibe como semilla propia su estado de entrada actual. Sustituye a «quemar tiradas».
- Hecho: `__artworkHash()` idéntico antes y después. Sin esto no se retira ningún maker.

**WP-04 · Calentamiento de programas (TRANSVERSAL).** Sin hash.
- Ficheros: `src/game/warmup.ts` (nuevo); una llamada al final del constructor de `Game` (tras L467).
- Pasos: compilar en la carga las cuatro variantes (día, nublado sin sombra, noche con faro, túnel de día). Todo material parcheado después se registra aquí, igual que las mallas LOD del kit.
- Hecho: `programs` plano en la secuencia mediodía → túnel → empieza a llover → anochecer → invierno.

**WP-05 · Confirmación de postes.** Sin hash.
- Ficheros: `test/platformClearance.test.ts` (nuevo, marcado `todo` para no romper el despliegue).
- Hecho: recuento de instancias de `catenary-poles` y `utility-poles` dentro de `PLATFORM_GEOM` ±1 u en las 30, más las capturas CCTV.

### Tren 1

**WP-10 · Sombras y dieta de emisores (PRE-1 flags, LUZ-2 1-6, PRE-2 de casas y proxies).** Dueño de `Scenery.ts` en este tren.
- Ficheros: `DayNightCycle.ts:186-200` y `:395-402`; `Scenery.ts:561-563`, `:698`, `:800-810`, `:913-934`, `:1227`, `:1383`, `:1636-1641`, `:2365`; `src/game/shadowRig.ts` (nuevo) y su test.
- Pasos:
  - near/far = `sunDistance ± 450`; bias −0,0005 más `normalBias` 0,5.
  - Caja ±130 en cabina y ±200 en exterior y CCTV (valor final por A/B a mediodía); foco 70 u por delante en cabina.
  - Anclaje a múltiplos de 16 texels; fundido de borde; `shadow.intensity` que se disuelve antes del corte de L402, que no cambia.
  - `castShadow = false` en lo que no resuelve un texel; vallas solo con captura A/B.
  - Commit aparte: muro de casa de 108 a 22 tri con UV por cara, y proxies de sakura y colina a 20 tri. En el mismo commit, atributo de estilo de casa por tier (derivado de `tierAtT`, sin tiradas) resumido en `userData.seedTable`.
- Hecho: sombra de contacto visible a las 10:30 sin acné en taludes; pase de sombra ≤ 20 draws y ≤ 70k tri por diferencia; programa nocturno sin cambios.
- Hash: flags y caja, no. Commit de PRE-2: semántico en `house-walls`, `sakura-shadow` y `hill-shadow`, y solo en ellos.

**WP-11 · Vía (SUE-1, SUE-4 mínimo, arcos, hilo).** Dueño único de `Game.ts:1113-1535`.
- Ficheros: además, `Game.ts:742-746` y `:824-846`; `signage.ts:193-231`; `src/game/trackArcs.ts` y `src/game/projectedSize.ts` (nuevos) con tests.
- Pasos:
  - Índice `(a,c,b, b,c,d)` como la carretera (`Scenery.ts:1478`); array propio para el desgaste.
  - Sección de 4 vértices por anillo: pie ±4,7 a `trackY − 0,56`, coronación ±3,0 a `trackY − 0,03`; en estación muere contra el muro del andén (x = 3,0).
  - Textura 512² de semilla propia, pardo-óxido más oscura que la traviesa; sin `roughnessMap`.
  - `sleeper-shadows` y `trackside-wear` a `visible = false`. Carril: solo color de vértice, sigue con 6 lados. `castShadow = false` en raíles (L1478) y postes (L1499).
  - Invierno: revisar el ×1,65 de L745. Lluvia: multiplicador de color en `ballastMat`, `groundMat` y `embMat` interpolado con `wetLingerSeconds`; no aplica en invierno.
  - Commit aparte: 48 arcos contiguos con la MISMA `BoxGeometry(3.4, 0.15, 0.95)` y el mismo `tagGroup('sleepers')`, visibles por tamaño proyectado desde `camera.position`. Comprobar que `sectorize.ts` los salta por «ya es local».
  - Commit aparte: hilo de catenaria a 4 tramos por vano (L1531).
- Hecho: puertas de vía de la lectura 1; guía miel legible; balasto bajo el faro de noche, en túnel y con lluvia (fila 5 de Diego); sin línea de corte mirando atrás.
- Hash: balasto, no. Arcos: solo estructural, con el semántico igual a `34d9dd41 / 214c25c6 / 69c0ac07 / a1f1c3bf`. Hilo: semántico de `catenary-wire`.

**WP-12 · Distancia de dibujo, rótulos y Tokio (PRE-4 a, PRE-5 rótulos, ítem 16).** Dueño de `City.ts` en este tren.
- Ficheros: `src/game/drawDistance.ts` (nuevo) y test; `City.ts:311`, `:363`, `:541-571`, `:607`; `signage.ts:82-137`; `src/game/textureWatch.ts`; en `Game.ts`, una llamada junto a L2244 con fase propia y un gancho tras `handleDoorsOpen` (L1040); una línea de registro de `level-crossings` en `Scenery.ts`.
- Pasos:
  - Grupo envoltorio solo para rótulos, insertado en la misma posición de hijo.
  - Umbral con el `fog.far` previo al override del túnel; histéresis; re-evaluación forzada en teletransporte y cambio de cámara; `level-crossings` visible siempre a menos de 260 u o con campana.
  - Rótulos con LRU (estación objetivo ±2), subida ≥ 1 s después de abrir puertas y nunca a ±0,5 s de cierre o anuncio, con marca propia en PerfLog. Canvas con `lang="ja"` y espera a la fuente.
  - Commit aparte: `[-18, 0, 18]` → `[-18, 18]` en las cúpulas de Tokio.
- Hecho: 8/8 idéntico tras PRE-4 a; `texUploads` solo sube a velocidad 0; filas 7 y 8 de Diego.
- Hash: no, salvo el commit de Tokio (`station-landmarks`).

**WP-14 · Oclusor y calidad (CAB-06 A, PRE-6 infra).** Sin hash.
- Ficheros: final del constructor de `src/game/CabInterior.ts`; `skyMesh.renderOrder` en `DayNightCycle.ts` (junto a L227); `src/game/quality.ts` (nuevo); `Game.ts:323-346`; entrada en el menú de pausa.
- Pasos: `renderOrder = -1` en cada malla OPACA de la cabina (no en el grupo) y `fog: false`; cúpula como último opaco; calidad leída antes de crear el renderer.
- Hecho: luna y testigos siguen pintándose al final; contrato de cabina verde; A/B por URL.

**Cierre del tren 1.** Dos cargas de `?canon&checkWorld` y re-captura única de RC1: el `semanticDiff` contra `5fd2cbf` lista solo `house-walls`, `sakura-shadow`, `hill-shadow`, `catenary-wire` y `station-landmarks`. Checkpoint: tabla medida contra las puertas de 2.4. Dos sondas.

### Tren 2

**WP-20 · Encuadre (CAB-01).** Sin hash.
- Ficheros: `Game.ts:1644-1650`, `:2064-2070`, `:2203-2206` (las tres llamadas pasan a un único `applyProjection()`); `src/game/framing.ts` (nuevo) y test; `CAB_FRAMING` exportado desde `CabInterior.ts`; `src/game/art021Contract.ts:10`.
- Pasos: FOV horizontal acotado (tope derivado del hueco real del HUD: rects del DOM y safe-area; ≈96° según Lena) y desplazamiento vertical de lente sobre `camera.projectionMatrix`; ojo, luna y cotas de `TrainConsist` intactos; instrumento `data-frame`; umbrales de LOD (108 u de pasajeros, arcos, rótulos, kit) en píxeles proyectados, recalculados en resize y cambio de cámara.
- Hecho: puertas de encuadre; el encuadre no salta al entrar al túnel; la lluvia sigue recortada al cristal; 4:3 y 16:10 sin cambio.

**WP-21 · Luz (LUZ-1, direccional única, entorno).**
- Ficheros: `DayNightCycle.ts:34-48`, `:287-306` y `:370-415`; `Game.ts:353-356` y `:2249-2259`; una línea tras `Game.ts:762`; `SakuraCanopy.ts:377`; `Passengers.ts:758`; `zoneAmbience.ts` (pesos) y su test; `src/game/sunPath.ts` (nuevo) y test.
- Pasos:
  - Dirección de luz separada del reloj: culminación de partida 55° en primavera y otoño, 72° en verano y 33° en invierno; azimut `136 + (t − 18)·15`.
  - `sunElevationDeg()` y `nightFactor` intactos.
  - Campo `hemiSky` en vez de copiar `skyTop`; rebote más alto; keyframe de hora azul hacia las 19,1.
  - Una sola direccional, con el relevo sol→luna pasando por intensidad 0; alias `moonLight` y override del túnel actualizados en el mismo commit.
  - El relámpago sigue tiñendo el ambiente con `FLASH_COLOR` (L374-381).
  - `uDayTint` para cartas de sakura y sprites de pasajeros.
  - PMREM a 64 px. `scene.environment = null` con `envMap` explícito en raíles, catenaria, tren y torres de Nagoya solo si el temporizador lo avala, y compensado en la misma calibración.
  - No se anima `toneMappingExposure`.
- Hecho: puertas de luz de la lectura 3; `nightFactor` idéntico en 24 horas enteras; fila 4 de Diego; paleta firmada por Yui en 4 estaciones × 3 cámaras; `?light=legacy` para A/B.
- Hash: no.

**WP-22 · Terreno (SUE-2).**
- Ficheros: `src/game/terrainMaterial.ts` (nuevo); `Game.ts:1229-1440` y `:747-757`; `Seasons.ts:26-34` y `:99-110`; `Scenery.ts:2265-2290`; `signage.ts:582-621`.
- Pasos: ruido 256² con mipmaps y anisotropía ≤ 4, leído a tres escalas; detalle neutro en luma para no romper el overdrive estacional; el valor y el tono se fijan en color de vértice y `Seasons` (objetivo de Yui en pantalla, primavera 10:30: quiet ≈(96,128,70)); hereda los `clippingPlanes`; no toca `PlaneGeometry(14000,14000,96,96)`.
- Hecho: puertas de suelo; nieve neutra en ventisca; sin moiré a ras desde 3,15 u.
- Hash: no.

**WP-23 · Fachadas (EDI-01, EDI-02).**
- Ficheros: `src/game/facadeShader.ts` (nuevo); `City.ts:138-198`, `:590-736` y `:745-755`; `Scenery.ts:276-286`; una línea en `Game.ts:2267`; retirada de `makeWindowGridTexture` en `signage.ts:269-327`.
- Pasos:
  - Todo derivado de `instanceMatrix` (válido con `?sectors=N`); hashes enteros, nunca `fract(sin())`.
  - Plantas de ~3,4 u; muro con albedo 0,35-0,55 y familia de tono por distrito (paleta de Yui; el `buildingColor` actual pasa a ser el vidrio).
  - Zócalo: acento saturado solo en downtown y youth, sobrio en business y bay, piedra o madera en shitamachi y green; acento ≤ 4 % de la fachada.
  - Fundido con `fwidth` calibrado a 3,3 px por planta a 300 m (4,2 px con el encuadre nuevo).
  - De noche, umbral por ventana con `WINDOW_DUSK_UNIFORM` y la misma energía media; a más de 300 m las ventanas se agrupan en bandas y el muro apagado no cae a 0.
  - EDI-02: mismo material con atributos por vértice, sin fusionar mallas; Fukuoka de piel lisa con una banda; tiradas de `rngCity` de L647-649 y L702 intactas.
- Hecho: puertas de fachada de la lectura 1; noche en ±10 %; las cuatro variantes precompiladas; `?facade=legacy`.
- Hash: no.

**WP-2H · HUD apaisado (CAB-02 mínimo y compositor).** Tren propio. Sin hash.
- Ficheros: bloque nuevo al final de `src/style.css` y el token de L45; `src/ui/UI.ts` (plantilla L250-282 y `updateTrain`); `src/ui/Controls.ts:53-58` y `bindPointer`.
- Pasos: `@media (orientation: landscape) and (max-height: 480px)`; una fila arriba; escala de la palanca corregida; táctiles ≥ 44 px; texto ≥ 11 px; alfa de chips más alto y sin `backdrop-filter` en marcha; velocidad, puertas, horario, próxima parada, palanca, freno de emergencia y aviso de carril nunca se atenúan; el chip de silencio no se atenúa mientras esté silenciado; hueco reservado para subtítulos; las cadenas que toque pasan por el catálogo `t(clave)`.
- Hecho: puertas de HUD de la lectura 1 a 852×393 con insets; validación táctil física; vertical y 4:3 sin cambio; A/B de blur en PerfLog.

### Tren 3

**WP-30 · Aire (LUZ-3).** Sin hash.
- Ficheros: `src/game/atmosphere.ts` (nuevo); `DayNightCycle.ts:108-132`; `Scenery.ts:433-434` y `:2485-2486`; `signage.ts:410-424`; `Game.ts:2231-2238` y escrituras tras L2259; `Passengers.ts:778`; `Precipitation.ts`; `glowCards.ts`; `test/zoneAmbience.test.ts`.
- Pasos: cielo bajo y niebla en el mismo espacio de color (en los dos niveles de calidad); densidad por altura y tinte hacia el sol, anulados con `tunnelF`; instalador explícito con assert.
- Hecho: puertas de aire; color medio del parabrisas dentro del túnel igual a las 13:00, a las 17:30 y con tormenta (±6/255); salida del portal sin salto; `?air=legacy`.

**WP-31 · Cielo (LUZ-4 reducido).** Sin hash (todo es `dynamic`).
- Ficheros: `Scenery.ts:34-63` y `:2399-2459` (incluida la línea de espacio de color de las nubes); `signage.ts:489-536`; `DayNightCycle.ts:443-446`.
- Pasos: cima iluminada y vientre en sombra respetando el tope de fill de L2444-2450; `tint` de nube sigue alimentado por `horizonColor`; estrellas con `visible = false` de día.
- Hecho: nubes ≥ 10 % del cielo; destello del relámpago en cielo y nube ≥ 90 % del actual; `?sky=lite`.

**WP-32 · Tono por distrito (SUE-3 tonal).** Sin hash. Mismo dueño que WP-22.
- Ficheros: `terrainMaterial.ts`; campo `groundTone` en `zoneAmbience.ts` y su test; `Game.ts:1248-1286` y `:1371-1393`.
- Pasos: atributo de vértice en llano y terraplén; ninguna línea ni junta; transiciones blandas. Uji en verde oscuro de té, Kōyasan, Karuizawa y Yoshino como suelo de bosque, Nara como pradera.
- Hecho: puertas de suelo por zona; fila 9 de Diego; validado en cabina antes que en exterior.

**WP-33 · Casas (EDI-03).** Hash 8/8 idéntico.
- Ficheros: `Scenery.ts:868-907`.
- Pasos: textura 128² de semilla fija; se queman las tiradas de `rngHouses` de L885-886 en el mismo orden, incluida la condicional; variante quiet (tabla oscura, yeso, pilares vistos) y variante mid (pared lisa y carpintería de aluminio) según el atributo de estilo de WP-10; shoji cálido de noche.
- Hecho: pared de casa al sol ≥ 120; `?canon&checkWorld` idéntico.

### RC2

**WP-K0 · Núcleo del kit (EST-3, contrato).**
- Ficheros: `src/game/ArtKit.ts` (parámetro `shade` apagado por defecto para ArtPass021/023, material emisivo con tono, atributo `aFx`, arrays preasignados, `seedTable` en `finish()`); `src/game/StationKit.ts`, `src/data/stationArt.ts`, `src/game/stationKitContract.ts` y `test/stationKitContract.test.ts` (nuevos); `src/game/Rng.ts:113-131`; instanciación en `Game.ts:446-447`.
- Tests puros sobre las 30: cuña del CCTV, carriles de puerta, gálibo, voladizo, apoyo en `groundHeightAt`, ventana de 3 paradas, función de LOD, y que lámparas y tablillas conservadas cuelgan de geometría del kit.
- Hecho: `enforce` (dev lanza, producción registra) y `data-stationkit`.

**WP-K1 a K6 · Familias (EST-1, EST-2 reducido, EST-5).** Un fichero por familia en `src/game/stationkit/`, para que no se pisen. Orden: terminal (9 estaciones, 3 subvariantes), market (6, 3 subvariantes), urban (2), green (3), bay (3), youth (4).
- Cada tren retira de `City.ts:289-436` y `:466-590` las instancias legacy de SUS estaciones en los 16 pools, compactando índices para no dejar instancias identidad; los pools desaparecen en el último tren.
- Nieve por máscara en lugar de `registerPool('roof')` (`City.ts:582`).
- Lectura de losa como geometría del kit. Susukino, Nishiki y Nara reciben solo sustrato y se revisan en las tres cámaras.
- Hash: sí. Re-captura por tren; el diff lista solo `platform-*` retirados y `stationkit-<familia>`.
- Hecho: por familia, tests verdes y revisión en cabina, exterior y CCTV, de día y de noche.

**WP-P · Postes fuera de andén (parte de VEG-4).** Solo si el ítem 7 lo confirma.
- Ficheros: `Game.ts:1486-1512` y `Scenery.ts:1216-1284`.
- Pasos: catenaria al lado contrario o ménsula desde la cubierta en las 14 estaciones de puerta derecha; línea de servicios desviada por detrás del andén en las 16 de puerta izquierda, como ya se hace en la trinchera.
- Hash: sí (`catenary-poles`, `catenary-arms`, `utility-poles`, `utility-arms`, `utility-wires`), en commit propio.
- Hecho: el test deja de ser `todo` y da 0.

**WP-V · Corredor (VEG-1 opaco).**
- Ficheros: `src/game/Trackside.ts`, `src/game/vegContract.ts` y test (nuevos); una línea en `Rng.ts` y otra en `Game.ts:446-462`; exportar el tier de `Scenery.ts:405-411`.
- Pasos: 32 tramos por fracción de vía; valla por tier, canaleta, cuneta y postes hectométricos blancos numerados en unidades de mundo; Y de `groundHeightAt`; huecos en andenes, paso a nivel y trinchera.
- Hash: sí, grupo nuevo `veg-corridor` construido el último, con `seedTable`.
- Hecho: puertas de corredor de la lectura 4; contrato con `enforce`.

---

## 4. Ahorros que financian y presupuesto de aceptación

Todas las cifras de esta tabla son recuentos de los lectores (emulación: triángulos ±0,5 %, draws ±10 %). No las he medido. Manda la tabla del ítem 2.

| Ahorro | Draws | Triángulos | Texturas | Hash |
|---|---|---|---|---|
| Flags de sombra (8) | −13 en el pase de sombra | −72k (−94k con vallas) | 0 | No |
| Balasto: almohadillas y desgaste ocultos (9) | −2 | +3,6k −16,7k | +0,67 MiB | No |
| Traviesas por arcos (14) | +3 | −82k | 0 | Solo estructural |
| Distancia = niebla (11) | −17 de media (0 a −34) | −12k | 0 | No |
| PRE-2, cuatro grupos (15) | 0 | ≈ −85k en color y ≈ −69k en sombra | 0 | Semántico declarado |
| Rótulos bajo demanda y PMREM (12) | 0 | 0 | ≈ −50 y −5,3 MiB | No |
| Terreno (19) | 0 | 0 | −10,3 MiB | No |
| Fachadas (20) | 0 | 0 | −4,1 MiB; 14 texturas menos | No |
| Estrellas de día (25) | −2 | — | — | No |
| Una direccional menos y entorno solo en metálicos (18) | — | — | Por fragmento, sin medir | No |
| Cabina como oclusor (10) | — | — | Fragmento en Adreno y Mali; ≈0 en iPhone | No |
| 16 pools de andén (RC2) | −16 en color y −3 en sombra | ≈ −30k | 0 | Sí |

**Saldo sobre el papel.**
- RC1 a mediodía: de 207-231 a ≈176-200 draws (0,85-0,87×); de ≈684k a ≈350-400k triángulos (0,51-0,58×); pase de sombra ≈20 draws y ≈45-60k triángulos.
- RC1 de noche: ≈ −16 draws; ≈0,6× en triángulos.
- RC2: el kit devuelve +3 draws en un encuadre típico (+7 en el peor tramo) y el corredor +3 o +4; saldo ≈165-190.
- Texturas: ≈ −68 MiB (≈ −18 sin los rótulos).
- Programas: ≈ +4 o +5 de un tope de +6. Es el margen más justo del plan.

**Lo que los recuentos no ven y nadie ha medido (fragmento).** Sube: terreno con 3 lecturas en vez de 1; niebla +8 ALU también de noche; nubes con sombreado; y +27 % de píxeles de mundo en cabina en iPhone por el encuadre. Baja: una direccional, el entorno en lo no metálico, 2 lecturas por fragmento de fachada, 7.456 quads con blending y el pase de sombra. El saldo se conoce solo con el temporizador de GPU y las sondas. El ahorro de CAB-06 A no se cita en ninguna nota.

**Presupuesto de aceptación.** Es la tabla de 2.4, completa, por pose. Si falla una cifra de coste, determinismo o físico no hay ×4 aunque salgan las capturas.

**Determinismo.**
- Tras cada commit de ahorro, dos cargas de `?canon&checkWorld`.
- RC1: semántico idéntico salvo los cinco grupos declarados; trenes 2 y 3, 8/8.
- RC2: diff limitado a lo declarado en cada tren.
- `__artworkHash()` de los canvas supervivientes idéntico a `5fd2cbf`.
- `npm test` (con los tests nuevos de dirección solar, arcos, distancia de dibujo, encuadre, contratos y zoneAmbience), `npx tsc --noEmit` y `npm run build` en cada tren.

---

## 5. Idiomas

**Decisión para la release candidate: interfaz y fichas en japonés, inglés y español, con inglés como idioma principal.** Nada más en esta versión; la segunda oleada (`zh-Hant`, `ko`, `de-DE`, `pt-BR`, `fr-FR`, luego `id`) se decide con datos reales de instalaciones.

| Tienda | Locales exactos |
|---|---|
| App Store Connect | `en-US` (principal), `ja`, `es-ES`, `es-MX` |
| Google Play | `en-US` (por defecto), `ja-JP`, `es-ES`, `es-419` |

Motivo del principal: Apple enseña el idioma principal donde no hay traducción, y cambiarlo exige una versión aprobada. Con español de principal, Alemania o Corea verían la ficha en español.

**Trabajo, en paquete propio «WP-L», fuera de los commits gráficos:**
- Catálogo por clave con inglés maestro, más `ja` y `es`. Hoy toda la interfaz es español fijo (`UI.ts`, las etiquetas de `DayNightCycle.ts:34-48`, `cameraModes.ts`, `index.html` con `lang="es"`); `Game.ts:59-65` solo elige el segundo idioma de megafonía.
- WP-L no edita `DayNightCycle.ts`: traduce en `UI.ts` por clave derivada de `phaseLabel`, para no pisar a WP-21.
- Selector de idioma, detección con `navigator.languages`, preferencia en clave prefijada `yamanote-lang`, y `<html lang>` según el idioma.
- En el HUD japonés las píldoras usan `nameJa`.
- Canvas de rótulos con `lang="ja"` (va en WP-12). `signage.ts` pide Hiragino, Noto Sans JP y Yu Gothic, que Android no tiene con ese nombre: hay que ver 戸 y 清 en un Android no japonés antes de afirmar que los kanji salen bien.
- Ficha japonesa: decir que es una línea ficticia (架空路線) y no usar marcas ni nombres de líneas de JR.
- Capturas de tienda: se hacen con el encuadre de CAB-01 cerrado y con el HUD ya en catálogo; como mínimo, `?hud=off`.
- Megafonía: se mantiene japonés + inglés, español opcional; los demás idiomas, subtítulos.
- Cuando exista empaquetado nativo: declarar idiomas en `CFBundleLocalizations` o carpetas `.lproj`.

**Bloqueante de tienda, ajeno al pase gráfico.** La megafonía se genera con `say` y las voces Kyoko, Mónica y Samantha (`scripts/build-pa.mjs:51` y `:104`, confirmado). La investigación afirma que la licencia de macOS no permite uso comercial; yo no la he verificado. Si se regraba, va en commit propio con escucha propia, para que el «cero diff sonoro» del pase gráfico siga siendo comprobable.

**Pendiente de revisor nativo.** El rótulo de cabina «戸締» (`CabInterior.ts:588`), que Haruto y la investigación creen que debe ser «戸閉», y la lista de terminología. Coste estimado por la investigación: 700-1.100 € para los tres idiomas, sin la regrabación.

---

## 6. Fuera de alcance y por qué

| Ítem | Por qué |
|---|---|
| EST-4 (edificios héroe) | Vetado por Marco, Yui y Sam; Kamakura por Haruto. Con el tren parado quedan detrás del maquinista. Primer encargo del ciclo siguiente |
| EST-2 completo (22 pools) y EST-1 a 27 recetas | Vetado por Aiko, Marco, Diego, Yui y Sam: recablea halos y emisivos de andén |
| EST-5: giro de losas, tonos por instancia, dieta y fusión de rótulos | Mueve hash por poco ahorro (veto de Sam) |
| EDI-04, EDI-05 | Mueven tipo de geometría o matrices de 7 grupos y cargan el pase de sombra de mediodía. EDI-04 es el primer candidato siguiente, con la reserva de triángulos |
| EDI-06 | Solo aporta de noche y toca el único perfil certificado |
| LUZ-4: capa alta, disco ocluible, cinturón de Venus | Vetos de Marco y Sam |
| LUZ-5 | Vetos de Marco, Yui y Sam: lectura extra e incoherencia con edificios |
| LUZ-6 | Vetos de Aiko, Marco, Yui y Sam: cambia la vara de medir. Solo se aprovecha el PMREM pequeño |
| LUZ-2 cadencia y stride de PRE-1 | Vetos de Aiko, Marco, Diego, Lena y Sam. Tras `?shadowStride`, apagada |
| SUE-3 con parcelas, juntas o textura de tier | Vetos de Aiko, Yui, Lena, Marco y Haruto |
| SUE-4 del menú (charcos, especular, nieve con cuerpo) y SUE-5 | No mueven las poses de comparación; entra solo la versión mínima de Diego |
| VEG-2, VEG-3, VEG-5 | Vetos de Marco, Yui, Lena, Aiko y Sam: relleno sin medir, excepciones de ocupación, semántica de señales |
| VEG-4, reescritura de la catenaria | Vetos de Marco y Sam; entra solo el arreglo de postes |
| VEG-6 (b) y PRE-4 (c) | +12 draws sin veredicto del iPhone |
| PRE-2 completo y raíl de 4 lados | Vetos de Yui, Haruto y Sam |
| PRE-3, CAB-06 parte B | Veto de Sam, también como contingencia |
| PRE-6: DPR adaptativo, Lambert, nivel «media», detección automática | Vetos de Marco, Diego, Yui y Sam |
| CAB-03, CAB-04, CAB-05 | Cabina aprobada y al límite de su contrato; CAB-05 mueve la exposición nocturna certificada |
| Señales encendidas en la vía o en la viñeta | Vetos de Aiko y Lena; condición de Haruto |

**Deuda que se declara en las notas de versión.** Audio por zonas (con suelo y fachadas por zona se notará más que hoy); el tren sin pantógrafo y con acabado exterior de cajas; tiendas de Fushimi Inari heredadas de «Takeshita-dori» (`City.ts:698-705`); Android y gama media sin medir; los PerfLog de la RC no son comparables con los de 0.2.3.

---

## 7. Riesgos y plan B si la verificación falla

| Ítem | Riesgo principal | Cómo se detecta | Plan B |
|---|---|---|---|
| Arnés (1) | Capturas no reproducibles | Dos pasadas difieren más de ±1 | Sin instrumento no empieza el tren 1 |
| NUEVO-C (4) | Re-granular texturas, cabina incluida | `__artworkHash()` | No se retira ningún maker; SUE-2 y EDI-01 conservan los canvas viejos sin usar |
| Sombras (8) | Acné en taludes; bordes que reptan con el sol girando | Vídeo parado a las 16:00 | Subir `normalBias` y `radius`; cuantizar la dirección solar; caja a ±200 |
| Balasto (9) | La escalera de traviesas o la guía miel se funden con la grava; blancos de invierno | ΔL < 20; matriz de 4 estaciones | Oscurecer la grava hasta el rango de Haruto; re-ajustar el ×1,65; no se vuelve al lecho invisible |
| Lluvia mínima (9) | Suelo demasiado oscuro o salto al escampar | Fila 5 de Diego | Bajar el multiplicador; interpolación más larga |
| Arcos (14) | El semántico se mueve; línea de corte visible | `__checkWorld` en 4 estaciones; vídeo mirando atrás | Revertir el commit; ampliar el umbral proyectado |
| PRE-4 a (11) | Aparición brusca a la salida del túnel; campana sin luces | Filas 2 y 7 de Diego | Cortes más largos; sacar el grupo del gestor |
| PRE-5 (12) | La subida cae en marcha y vuelve el tirón por estación | `texUploads` con velocidad > 0 | La parte de rótulos sale; la puerta de texturas pasa a ≤ base |
| PRE-2 (15) | El chaflán de los muros se echa de menos desde la cámara exterior | Capturas exteriores | Prisma con más lados antes de la re-captura; fuera de eso, se acepta |
| CAB-06 A (10) | Luna o testigos pintados antes de tiempo | Capturas de cabina | Revertir el `renderOrder` |
| LUZ-1 (18) | Blancos quemados; todo se recalibra a la vez; salto en el relevo sol→luna | Puerta de quemados; serie horaria | Tope de albedo 0,55 y bajar la clave; si Yui no firma, `?light=legacy` por defecto y se declara ×3 |
| Entorno en metálicos (18) | Lo mate pierde relleno; no ahorra lo previsto | Temporizador de GPU; pares | No se aplica: queda el PMREM pequeño con el entorno actual |
| SUE-2 (19) | «Nieve salvia»; moiré rasante; fill en gama media | Ventisca; vídeo en marcha | `?terrain=lite` por defecto; si tampoco calibra, textura actual y cae la puerta de suelo |
| EDI-01 (20) | Moiré a 300-600 m; fachadas lavadas; energía nocturna distinta | Estabilidad de Marco; noche ±10 % | «Paso 0» del lector: subir albedo y oscurecer vidrio en las constantes actuales; la escala métrica se declara incumplida |
| EDI-02 (21) | Torres de Nagoya mates sin su reflejo | CCTV y cabina de Nagoya | `envMap` explícito; si no, se quedan con el material de hoy más albedo |
| CAB-02 (22) | Regresión táctil o de safe-area | Validación física a 852×393 | El tren 2H no se publica y el ítem 23 espera |
| CAB-01 (23) | La sonda nocturna baja de 59 fps | Sonda con `frame=legacy` y con la publicada | Escalera de C2; último peldaño `?frame=legacy` y ×3 |
| LUZ-3 (24) | Cambia los 13 cielos; material sin parche; bruma dorada en el túnel | Assert en dev; fila 3 de Diego | `?air=legacy` conservando solo el arreglo de espacio de color; si el horizonte no pasa, ×3 |
| LUZ-4 (25) | Centelleo en nubes pequeñas; el relámpago no llega a la nube | Fila 4 de Diego | `?sky=lite` por defecto |
| SUE-3 (26) | Efecto «campo de golf» o «papel milimetrado» | Cabina antes que exterior | Se apaga; la puerta de zona se declara incumplida |
| EDI-03 (27) | Una tirada perdida rebaraja ~470 casas | `?canon&checkWorld` | Revertir; las casas se quedan con la textura actual |
| StationKit (28-30) | Volumen de autoría; clones; estaciones certificadas tocadas; salto de LOD | Tests del contrato; tres cámaras; panel | Solo se publican familias completas y acabadas. Las que no lleguen no entran, y se declara ×3: nunca carcasas a medias ni dobles cubiertas |
| Postes (31) | El fallo no se confirma, o el desvío de hilos queda feo | Test e imagen | Si no se confirma, no se toca nada; si el desvío no convence, poste al lado contrario |
| VEG-1 (32) | Draws al alza; líneas finas que centellean | Estabilidad de Marco; contrato | Dejar solo canaleta, cuneta y hectométricos; la valla espera |
| Presupuesto | Triángulos o sombra no pasan el checkpoint | Tabla tras el tren 1 | Apagar también las sombras de vallas (−22k); no se empieza el tren 2 hasta pasar |
| Sondas | Mediodía con sombras nunca medido; Android sin datos | Línea base del tren 0 | Si la base de 0.2.3 ya falla a mediodía, se replantea la caja y el mapa antes del arte. Ningún dispositivo sin sonda se declara certificado |

---

## 8. Decisiones que se elevan a Rubén

1. Versión de cada tren publicable (`package.json` y `package-lock.json` a la vez).
2. Marcas de embarque en el andén (C10): la propuesta es que entren; hace falta su sí antes de la familia terminal.
3. Megafonía: regrabar o no antes de cualquier envío a tienda.
4. Idioma principal `en-US` en las dos fichas.
5. Publicar RC1 sin la etiqueta ×4 y reservarla para RC2.
6. Corregir «戸締» a «戸閉» cuando lo confirme el revisor nativo.