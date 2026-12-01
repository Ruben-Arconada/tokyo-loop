# Japan Loop (ジャパンループ) — notas para Claude Code

Simulador de conducción ferroviaria en Three.js. PWA instalable desplegada en
GitHub Pages: `https://ruben-arconada.github.io/tokyo-loop/`.

El juego se llama **Japan Loop** desde 2026-07-26, pero el repo, la URL, el
`package.json` y el nombre de caché conservan "tokyo-loop" **a propósito**:
renombrar el repo rompería la PWA ya instalada en los móviles y la URL de Pages.

Sistemas y decisiones de diseño: `docs/SISTEMAS-V014-V015.md`,
`docs/ESTRATEGIA-GRAFICA.md`, `docs/DIRECCION-ARTE.md` y — para TODO lo
gráfico del ciclo 0.2.0 (atmósfera por distrito, halos, cristal de cabina,
regla de anclaje al suelo) — **`docs/SISTEMAS-0.2.0.md`**, que además lista
las condiciones firmadas por el panel; y **`docs/SISTEMAS-0.2.1.md`** para la
vertical Susukino→Nishiki, el kit modular, los pasajeros híbridos, sus
presupuestos y la comparación exacta contra 0.2.0; y
**`docs/SISTEMAS-0.2.1.2.md`** para el pase de fabricación de cabina, sus
texturas funcionales y el presupuesto post-merge; y
**`docs/SISTEMAS-0.2.4.md`** para la release candidate gráfica de 0.2.4 (objetivo «×4»,
etiqueta pendiente de las sondas físicas): fusibles
de URL, luz y aire, terreno y fachadas, StationKit, corredor, HUD apaisado,
idiomas y la tabla de coste medida. Quien toque gráficos lee los documentos
que afecten a su sistema antes de editarlo.

Dos reglas de ese ciclo que NO se pueden olvidar:

1. **Todo lo que se apoya en el suelo pregunta al suelo** (`groundHeightAt`
   cerca de la vía, `terrainRelief` lejos). Los carteles de neón flotaron
   desde su creación por una Y absoluta — los halos nocturnos los delataron.
2. **Lo que pertenece a una superficie 3D no puede vivir en un overlay 2D de
   pantalla** (va 1 frame por detrás y no se escorza). En el canvas 2D solo
   óptica de pantalla: gotas y flare. El aderezo del cristal es textura del
   plano 3D en CabInterior.

Reglas nacidas en 0.2.1:

3. **La fachada que mira a la vía se valida desde la cámara real.** En
   `frameAt`, el frente de un edificio colocado a `side * offset` está en
   `side * width/2`; el signo contrario escondió todo el detalle detrás.
4. **El volumen de estación incluye sus cámaras.** Las filas de barrio terminan
   antes del footprint de 70 m y no pueden invadir el CCTV fijo. Cabina,
   exterior y andén se revisan siempre.
5. **Detalle móvil = fusionado y con LOD.** La vertical estática no puede pasar
   10/12 draws ni 50k tri; el personaje 3D vuelve a sprite fuera de 108 u y no
   puede pasar 6 draws/10k tri. Los límites viven en `art021Contract.ts`.
6. **No uses una referencia image-to-3D como escena terminada.** Puede alimentar
   un hero prop aislado; estación/barrio se construyen con módulos editables,
   anclados y fusionables. Criterio y prompts en `SISTEMAS-0.2.1.md`.
7. **Una sola huella de andén.** `PLATFORM_GEOM` en `City.ts` gobierna
   procedural, ArtPass y ambos LOD de pasajeros. No redeclares 3/14/70.
8. **Presupuesto no significa pantalla blanca.** Los informes runtime lanzan
   en desarrollo; producción registra la infracción y sigue. El test debe
   ejercer `enforceStatic/HybridArtBudget`, la misma unidad que llama el
   builder.
9. **Detalle de cabina = ensamblado, no malla por tornillo.** Junta, wipers,
   biseles, marcos, tornillos e interruptores viven en una malla fusionada; los
   dos paneles laterales comparten geometría/material/textura. El informe real
   se expone en `data-cab0212` y no puede pasar 20 draws, 3.500 tri, 10 texturas
   y debe conservar cero luces/materiales lit. Las tres cámaras siguen siendo
   parte del contrato.

## ⚠️ El origen es COMPARTIDO con los demás proyectos (incidente 2026-07-28)

Todos los proyectos de Rubén se publican bajo el **mismo origen**
`ruben-arconada.github.io` — solo cambia la carpeta. Y `CacheStorage` (igual que
localStorage, IndexedDB y las cookies) está aislado **por origen, no por
carpeta**. Es decir: Japan Loop, Abismo y Abismo 2 comparten un único espacio de
cachés y se ven las claves entre sí.

**Qué pasaba:** los tres service workers tenían la misma línea en `activate`:

```js
keys.filter(k => k !== CACHE).map(k => caches.delete(k))   // ← MAL
```

Es el copia-pega clásico de "limpia tus versiones antiguas"… salvo que aquí
borraba **todas las claves del origen que no fueran la propia**, o sea las
cachés de los proyectos vecinos. Cada vez que se activaba una versión nueva de
un service worker (no en cada visita: solo al instalarse/activarse uno nuevo),
los otros dos juegos perdían su contenido offline y tenían que redescargarlo
todo en la siguiente visita **con conexión**. Si el jugador abría el juego sin
red después de eso, no había nada guardado.

Nadie lo detectaba porque cada repo, leído por separado, parecía correcto.

**La regla, para siempre**: el nombre de caché lleva prefijo de proyecto y el
borrado solo puede tocar claves con ESE prefijo.

```js
keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))
```

## 🔧 El service worker se GENERA — no lo edites en `public/`

**`public/sw.js` ya no existe. No lo recrees.** La plantilla es
[src/sw-template.js](src/sw-template.js) y el plugin `swGeneration` de
[vite.config.ts](vite.config.ts) emite el `sw.js` real en cada build,
horneándole dentro la **generación** y la **lista exacta de ficheros
emitidos**. **Ya no se bumpea ningún `CACHE` a mano**: cada build tiene su
caché `tokyo-loop-<generación>` y el `activate` barre las anteriores.

Seis invariantes que costaron una prueba fallida (o una auditoría) cada una:

1. **Horneado, no leído por red.** Un SW se mata y reinicia constantemente; si
   necesita `fetch` para saber el nombre de su propia caché, offline no sirve
   NADA. Lo que haga falta para responder sin red va dentro del worker.
2. **Instalación transaccional**: bundles primero, `index.html` al final, y si
   algo falla `caches.delete(CACHE)` antes de propagar el error — `caches.open`
   crea la caché antes de que `addAll` pueda fallar, así que un despliegue a
   medias dejaría una caché huérfana.
3. **La generación cubre TODO lo que forma una generación**: nombres de
   bundles + la plantilla + `index.html` + el manifest. Con solo los bundles,
   cambiar el worker sin tocar un chunk reutilizaba el nombre de la caché VIVA
   y una instalación fallida la borraba.
4. **La revalidación va en `event.waitUntil()`**. Al servir desde caché se
   responde antes de que la red termine, y un worker sin nada pendiente lo
   matan — con la escritura a medias.
5. **El HTML no se escribe NUNCA en tiempo de ejecución.** Un documento
   pertenece a la generación cuyo `install` lo guardó, junto a los bundles
   exactos que pide. El handler de `fetch` guardaba el HTML de cada navegación
   — y justo tras un despliegue el worker al mando es el VIEJO, así que
   archivaba el shell NUEVO encima del suyo; si la instalación nueva fallaba,
   el siguiente arranque sin red servía una página que pedía scripts que nadie
   tenía. Era un segundo escritor deshaciendo la invariante 2. Los documentos
   se buscan además por RUTA (`documentKey`), no por URL: `?seed=` y `?canon`
   los lee la página, no eligen otro documento.
6. **Una navegación no espera a la red para siempre.** `fetch` solo RECHAZA
   cuando no hay red; con red que no contesta (túnel, una raya, portal cautivo)
   cuelga hasta el timeout del navegador, un minuto o más, con la copia entera
   en caché. Si hay copia, la red compite contra `NAVIGATION_TIMEOUT_MS` (3 s)
   y un 4xx/5xx tampoco sustituye a una copia que funciona. Sin copia no hay
   límite: cortar la primera visita enseñaría una página de error.

La página de privacidad (`public/privacy/index.html`) va en la precarga y su
CONTENIDO entra en la generación, igual que los `.m4a`: nombre fijo, así que
el nombre solo no delataría un cambio.

**Cómo se prueba.** Servir `dist/` dentro de una carpeta `tokyo-loop/` y
comprobar los CINCO casos: instalación, offline (matando el servidor),
actualización, actualización interrumpida y **conexión colgada** (un servidor
que acepta la conexión y no responde: el juego tiene que abrir desde la copia a
los ~3 s, no al minuto). Dos trampas de la receta de siempre: el navegador
integrado bloquea la navegación con el servidor caído, y pedir con `fetch`
desde la página ya cargada **no es una navegación** (`mode: 'navigate'`), así
que no ve ni la invariante 5 ni la 6. Por eso `test/serviceWorker.test.ts`
ejerce el handler de la plantilla real con caché, red y reloj falsos — entra en
`npm test` — y la comprobación final se hace navegando de verdad (un Chrome
headless por CDP sirve: `Page.navigate` sí navega con el servidor caído).

Arreglado a la vez en los tres repos afectados: `tokyo-loop`, `abismo` y
`abismo-2`. `neon-exodus-2087` tiene manifest pero todavía no tiene service
worker: si algún día se le añade uno, debe nacer con prefijo.

**localStorage vive en el mismo origen compartido.** Por eso todas las claves de
este juego van prefijadas (`yamanote-season`, `yamanote-best-score`…). Mantener
esa costumbre: una clave genérica tipo `settings` chocaría con la de otro juego.

## 🐚 El cascarón: arranque, errores, pausa y build de tienda

Lo que rodea al juego vive en `src/boot/`, `src/storage.ts`, `index.html` y
`main.ts`. Antes de esto, todo lo que fallaba alrededor del juego acababa igual:
el fondo `#05060a` sin una sola letra. Reglas que salen de ahí:

1. **`localStorage` solo a través de [src/storage.ts](src/storage.ts)**
   (`readPref`/`writePref` y los lectores tipados `readEnumPref`,
   `readFlagPref`, `readCountPref`). No lanzan nunca y validan lo leído contra
   las listas reales. Un `localStorage.getItem` suelto en un inicializador de
   campo tumba `new Game()` con el almacenamiento bloqueado; un `setItem`
   suelto dentro del frame mata el bucle con la cuota llena (three llama al
   callback ANTES de volver a pedir el frame). El módulo NO pone el prefijo
   `yamanote-`: lo sigues escribiendo tú, idéntico al que ya hay en los móviles.
   (La única excepción es `PerfLog`, que guarda su log con su propio
   `try/catch` en los cuatro accesos.)
2. **El bucle se arranca y se para con `FrameLoop`** (`this.loop` en Game),
   nunca con `renderer.setAnimationLoop` a pelo. Parar three DESDE DENTRO del
   callback deja un rAF zombi y la siguiente reanudación abre una segunda
   cadena: dos ticks por vsync hasta recargar. Así quedaba la sesión después de
   cada sonda (`finishProbe` pausa desde `step`). `test/frameLoop.test.ts` lo
   prueba contra el `WebGLAnimation` real de three.
3. **Ocultar la página es PAUSA**, no solo silencio: `visibilitychange` /
   `pagehide` abren el menú de pausa (por la UI, que es la dueña del flag) y el
   jugador decide cuándo se mueve el tren. El Wake Lock se mantiene EXACTAMENTE
   mientras el bucle corre. Consecuencia para quien pruebe en navegador:
   cambiar de pestaña pausa el juego y cancela una sonda en curso.
4. **Solo hay dos caminos fatales**, y cada uno lo informa su dueño: el
   `try/catch` de `main.ts` (la construcción lanzó; distingue «sin WebGL 2») y
   `Game.failLoop` (el bucle lanzó; antes era imagen congelada con audio). En
   dev ambos RELANZAN: los informes de presupuesto lanzan a propósito. La red
   global (`error` / `unhandledrejection`) **nunca** es fatal — avisa una vez y
   se aparta; hacerla fatal durante el splash tapó con «no ha podido arrancar»
   un juego que se había construido bien.
5. **Pérdida de contexto WebGL**: `webglcontextlost` pausa y avisa;
   `webglcontextrestored` repone lo que three NO gestiona — hoy `DITHER`
   (`applyOwnGlState`) y el entorno PMREM (`buildEnvironment`, que no tiene
   imagen que re-subir). Todo estado GL propio nuevo entra en esas dos
   funciones o se pierde en la primera restauración. Se fuerza con la extensión
   `WEBGL_lose_context`.
6. **Los textos del cascarón NO pasan por i18n**: viven en
   `src/boot/messages.ts` (en/ja/es) porque son las pantallas que salen cuando
   lo demás no funciona. Hablan el idioma elegido en el juego (clave
   `yamanote-lang`) y, si no hay, el del dispositivo. Sus estilos `boot-*` van
   inline en `index.html`: tienen que estar antes de que llegue ninguna hoja.
7. **Build de tienda**: `npm run build:store` → `dist-store/`, con
   `VITE_STORE_BUILD=1`, `base: './'` y SIN service worker (ni emitido ni
   registrado). El propio build falla si se le cuela una ruta `/tokyo-loop/` o
   un `navigator.serviceWorker`. Lo que sea solo-web va detrás de
   `import.meta.env.VITE_STORE_BUILD !== '1'`. `npm run build` (Pages) no cambia.
   Como nadie lanza el build de tienda hasta el día de empaquetar,
   `test/buildFlavours.test.ts` construye LOS DOS sabores en memoria dentro de
   `npm test` (que el deploy ejecuta antes de construir): el guard corre en
   cada push, no solo cuando alguien se acuerda.

## 🎲 El mundo estático es DETERMINISTA — no metas `Math.random()` en él

Ver [src/game/Rng.ts](src/game/Rng.ts). La semilla por defecto es
`japan-loop-0.5-world-1` y `?seed=loquesea` reparte otro Japón. Cada **sistema**
tiene su propio flujo (`worldStream('vegetation')`, `'city'`, `'houses'`…), y eso
es lo importante: con una secuencia global, añadir una sola llamada en cualquier
sitio desplaza todos los sorteos posteriores y rebaraja el mundo entero.

Reglas al tocar el escenario:

1. **Nada de `Math.random()` en la construcción del mundo.** Usa el flujo del
   sistema que estés tocando.
2. **Dos módulos no pueden compartir nombre de flujo** o sortearán exactamente
   los mismos números. Le pasó a Scenery y City con `'city'`; hoy son
   `'skyline'` y `'city'`.
3. **Las texturas son artwork, no reparto**: semilla FIJA (`mulberry32(0x…)`),
   para que se vean igual en todos los mundos. Todo `signage.ts` va así.
4. **Lo dinámico se queda sin sembrar a propósito** (pasajeros, precipitación,
   frentes de clima, audio): es jugabilidad, no maquetación. Márcalo con
   `userData.dynamic = true` para que no ensucie el fingerprint.
5. **Las melodías tienen su propia semilla por estación** y su propio
   `hashString` local: cambiar de mundo no puede cambiar lo que suena en
   Kiyomizu, y unificar ese hash reescribiría las treinta.

**Cómo se comprueba** (en dev, consola): `__worldHash()` devuelve un
fingerprint CUANTIZADO de los datos generados — matrices, colores y atributos
instanciados. **No compares capturas píxel a píxel**: WebGL cambia con la GPU,
el driver y el antialiasing aunque el mundo sea idéntico. `__fingerprintDiff(a,b)`
dice qué partes se movieron. El informe de rendimiento (**`PerfLog` v4**) lleva
la semilla, la versión y el commit: dos vueltas solo son comparables si
coinciden los tres. Formato y trampas en `docs/SISTEMAS-V014-V015.md`.

`__semanticHash()` es el gemelo **ciego a la partición**: agrupa las
instancias por el nombre que declara el builder (`tagGroup`), las ordena como
CONJUNTO y digiere con el recuento dentro, así que da igual si un pool está
entero o repartido en ocho sectores. Es el que tiene que referenciar la
sectorización; el estructural cambiará entonces y eso es correcto.

### Cómo se comprueba que un refactor no cambió el mundo

Los tres huecos que había aquí (escenario sin fijar, nubes contaminando el
mundo estático, ~110 grupos sin etiquetar) están **cerrados**. El contrato hoy:

- **Escenario canónico** (`CANONICAL_SCENARIO` en `worldHash.ts`): semilla por
  defecto + primavera + despejado + clima automático APAGADO. Cárgalo con
  **`?canon`**, que lo fija ignorando lo que haya en `localStorage` — sin él,
  un perfil dejado en invierno da otro número y parece un cambio del mundo.
  Los dos fingerprints llevan dentro el escenario y avisan por consola si no
  es el canónico.
- **`__checkWorld()`** en la consola de dev recorre las CUATRO estaciones,
  compara con la tabla de `src/game/worldReferences.ts` y deja el mundo como
  estaba. Las cuatro hacen falta: una partición puede conservar primavera y
  romper el repintado estacional, que reescribe doce búferes de color.
- **`?canon&checkWorld`** ejecuta el mismo chequeo y escribe el resultado en
  `data-world-check`; `data-art021` y `data-render-info` exponen en dev el
  presupuesto real post-merge y el último frame para auditorías automatizadas.
  Receta independiente literal: servidor de dev en `localhost:5173` (ojo: en
  el Mac de Rubén `127.0.0.1:5173` puede ser OTRO proyecto), vaciar
  localStorage/sessionStorage, abrir
  `http://localhost:5173/?canon&checkWorld` dos veces. Mide el mundo entero en
  `spring→summer→autumn→winter`, no «cuatro estaciones» ferroviarias. El
  auto-check se ejecuta directamente tras el constructor: no lo vuelvas a
  meter en `requestAnimationFrame`, que se congela en tabs de automatización.
- **`npm test`** ejecuta las propiedades de partición sin navegador
  (`test/worldHash.test.ts`, runner nativo de node, sin dependencias nuevas):
  las mismas instancias en 1, 2 y 8 sectores dan un solo hash, contiguas o
  repartidas en round-robin.

Al sectorizar: **el semántico DEBE seguir igual, el estructural cambiará** y
eso es correcto — re-captura el estructural cuando el refactor esté cerrado.

### ⚠️ Alcance EXACTO de la garantía (no es «todo el mundo»)

Lo que se puede afirmar: **los pools INSTANCIADOS se pueden repartir entre
sectores libremente y el hash semántico aguanta**. Lo que NO:

- **Solo se recorren `Mesh`, `Points` y `Line`.** `Sprite` queda fuera (sol y
  luna, que van marcados `dynamic` a propósito para que la exclusión esté
  declarada y no sea un accidente). Cualquier tipo dibujable nuevo es
  invisible al hash hasta que el recorrido lo aprenda. Esto ya mordió: los
  cables del tendido llevaban `tagGroup` y **no entraban en el hash**, así que
  parecían cubiertos sin serlo.
- **`Points` y `Line` se digieren como UN registro con el búfer entero**, al
  revés que las instancias, que se aplanan una a una. Vale mientras cada uno
  sea un objeto único; deja de valer el día que se sectorizen estrellas,
  pétalos o la catenaria. Aplanarlos antes de tocarlos.

**Una referencia escrita a mano se pudre.** El número viejo `e7cdb9f8` se
anotó como «el semántico de la semilla por defecto» y al re-medirlo en el
mismo commit con almacenamiento limpio daba `851a0eed`; nunca se supo por qué.
Por eso la tabla vive en el repo y la compara `__checkWorld()`, no el ojo.

## 🧩 Sectorización del anillo (prueba 1 medida, tras bandera)

Informe completo con tablas: `docs/SECTORIZACION-PRUEBA-1.md`. Lo esencial:

- El culling de frustum siempre estuvo BIEN; no tenía dónde morder: cada uno de
  los ~89 `InstancedMesh` abarca el anillo entero, así que su esfera envolvente
  siempre corta el frustum. Medido: 78 de 89 pools se dibujaban ENTEROS.
- **`src/game/sectorize.ts`** parte los pools como PASE POSTERIOR sobre la
  escena construida, detrás de **`?sectors=N`** y **apagado por defecto**.
  Salta lo `dynamic`, lo sin `tagGroup`, pools <24 instancias y los ya locales.
  NO toca `Points`/`Line`/`InstancedBufferGeometry` (ver alcance, arriba).
- Contrato verificado: semántico `494d8caa` idéntico a 1/4/6/8; el estructural
  cambia con cada N. Triángulos −34 %…−62 %; draws suben a 200–298. **El
  veredicto lo da el iPhone con tiempo de frame**, no un Mac contando draws.
- **El botón «Prueba A/B de sectores»** (antes «de tirones», su hipótesis se
  cerró) alterna anillo entero/partido POR TRAMO — intercalado a propósito: la
  térmica del iPhone (58,8→43 fps en 6 min) haría trampa en dos vueltas
  separadas. El log (PerfLog v5) sale con `segments: {'sectors:off', 'sectors:on'}`.
- ⚠️ `setSectorsEnabled` SEPARA del árbol la copia que no toca (esconderla con
  `visible=false` duplicaba el mundo ante el fingerprint, que recorre el
  grafo). Y es SOLO para medir dentro de un escenario: el repintado estacional
  guarda referencias a las mallas originales.
- Siguiente paso decidido: repartir por FRACCIÓN DE VÍA (`t`), no por ángulo —
  el anillo es un estadio, no un círculo, y por eso 6 gana a 8 en unas poses y
  pierde en otras.

## 🚃 La cabina y el tren comparten cotas — no las dupliques

`src/game/CabInterior.ts` construye la cabina del conductor DERIVANDO todo de
las constantes exportadas de `TrainConsist.ts`: `WINDSCREEN` (las dos lunas y
el montante — las lee también `buildNoseGlass`, así que cambiar `paneX`/`paneW`
cambia la cara del tren POR FUERA), `CAB_SIDE_WINDOW` (la ventanilla del
maquinista: el hueco interior y el cristal exterior son la misma constante),
`CAB_LEN_IN_CAR` (el acristalamiento de salón se retranquea para no pasar por
encima de la cabina), `HALF_W`/`FLOOR_Y`/`ROOF_Y`/`WALL_T`/`NOSE_LEN`.
**Ningún número de la cabina se elige a ojo**; si algo no casa, la constante
compartida es el sitio donde arreglarlo.

Trampas que ya costaron una iteración cada una: la cabina es UNLIT con el
sombreado horneado en colores de vértice (iluminarla con el sol del mundo la
hacía cambiar de color según el rumbo y salir 5× más clara bajo tierra que a
mediodía); `box().rotateX()` gira alrededor del ojo del conductor, usa
`tilted()`; nada montado a menos de medio grosor del panel o queda DENTRO;
戸締灯 se enciende con puertas CERRADAS; el manómetro es BC/MR (la aguja SUBE
al frenar); los testigos son aditivos para no tapar su leyenda; y la lluvia de
`WindshieldFX` se recorta al cristal vía `CabInterior.windscreenNdc()`.
(El rótulo sigue siendo 戸締: pasarlo a 戸閉 está pendiente de revisor nativo y
de la decisión de Rubén; es una sola cadena en `buildScreens`.)

Tres más, de la release candidate gráfica de 0.2.4: la cabina se dibuja la PRIMERA de los opacos
(`OPAQUE_ORDER.cab` de `gfxFlags.ts`, puesto por `claimDrawOrder()` en cada
malla OPACA — nunca en el grupo, que arrastraría la luna y los testigos, ni en
las transparentes) y el cielo el último (`?occluder=legacy` devuelve el orden
de 0.2.3 para un A/B); el cristal solo se repinta desde su propio
`onBeforeRender`, cuando `glassRepaint.ts` lo da por debido: no llames a
`paintGlassDressing` desde `update()`, que eran hasta 28 subidas de 1,5 MiB
por segundo en la boca del túnel; y la textura del cristal va declarada
`LinearSRGBColorSpace` A PROPÓSITO (es la imagen certificada): etiquetarla sRGB
oscurece las esquinas y enfría la escarcha, y pre-codificar la paleta no lo
compensa, porque el canvas mezcla las capas en bytes.

El pase interno 0.2.1.2, publicado como 0.2.2, añade solo fabricación visible:
gasket panorámico, wipers, biseles, juntas, tornillería, interruptores, 時刻表
y paneles laterales. No subas esos documentos al HUD ni redibujes sus
CanvasTexture por frame. El contrato, las capturas y la prueba física preparada
están en `docs/SISTEMAS-0.2.1.2.md`.

## 🎚️ Calidad: dos niveles ESTÁTICOS (`src/game/quality.ts`)

`high` es 0.2.3 exacto y el único certificado; `low` (tope de DPR 1,5, sin
MSAA, sin pase de sombra, variantes lite) es un freno de mano manual y figura
como «no certificado». Se resuelve al importar el módulo, ANTES de crear el
renderer: `?quality=low|high` gana y no se guarda; si no, la preferencia
`yamanote-quality`; un cambio se aplica al recargar. **`?canon` ignora la
preferencia guardada** (como la estación y el clima): toda captura y toda tabla
de coste salen en `high` salvo `?canon&quality=low`. Nada de detección ni de
DPR adaptativo (vetados). Dos trampas ya pisadas: lo que se dimensiona EN
PANTALLA (las estrellas) usa `screenPixelScale()`, no el ratio del renderer —
three ya multiplica `PointsMaterial.size` por él, y seguirlo encogía el cielo
un 25 % en `low`—; y `sunLight.castShadow` nace de `QUALITY.shadows`, porque
una luz que proyecta cuenta en `NUM_DIR_LIGHT_SHADOWS` aunque el mapa de
sombras esté apagado y compilaría un juego de programas para tirarlo.

## 🌿 0.2.3: Nara es la tercera familia, y SUSTITUYE el landmark legacy

`src/game/ArtPass023.ts` demuestra `green` en Nara, contigua a Nishiki. Usa el
kit neutral `ArtKit.ts`; no copies `ArtPass021` para la siguiente familia. Su
contrato real es ≤3 draws de día, ≤4 de invierno, ≤12k tri, 0 texturas y 0
luces. Solo la malla opaca de estación proyecta sombra.

Las veinte mallas antiguas de árboles de `City.addLandmarkProps('nara')` ya no
existen, pero sus **30 llamadas a `rngCity` sí**: radio/x/z × 10. No las borres
ni las reordenes o todos los landmarks posteriores cambiarán de semilla. El
borde green usa su propio flujo `art023-nara-edge` y todo apoyo nace de
`artFrameAt`/`groundHeightAt`.

La sonda larga habitual ahora es **«🌿 Prueba gráfica 0.2.3»**: 24 tramos
Nishiki↔Nara, invierno+ventisca+22:00, cuatro segmentos por lugar/mitad térmica.
La A/B de sectores sigue Kiyomizu↔Fushimi y no cambia. Inicio y Pausa muestran
versión+commit porque una PWA móvil no se puede certificar sin saber qué build
sirvió. Contrato, capturas y estado honesto en `docs/SISTEMAS-0.2.3.md`.

La prueba física de `0.2.3 · 537065f` quedó aprobada el 2026-08-18 en el iPhone
probado: 419,7 s, 59,9 FPS, p95 18,3 ms, siete frames >33 ms, sin pausas ni
deriva entre mitades; temperatura templada —algo mayor junto al procesador—,
mejora visual confirmada y reapertura correcta en modo avión. El alcance exacto
y los cuatro segmentos están en
`docs/panel-equipo/certificacion-movil-0.2.3.md`; no extrapoles este certificado
a dispositivos no probados.

## 🎛️ 0.2.4: fusibles, aire, estaciones por familias e idiomas

Detalle, tablas y la lista de fusibles en **`docs/SISTEMAS-0.2.4.md`**; el plan
que firmó el equipo (qué significa el objetivo «×4», vetos y presupuesto), en
`docs/panel-equipo/acta-diseno-0.2.4.md`. Lo que no se puede olvidar:

1. **Todo cambio visual nace con su fusible de URL** en `src/game/gfxFlags.ts`
   (interfaz + `GFX_DEFAULTS` + `parseGfxFlags` + test). Es un A/B y un freno:
   vale para cualquiera, se lee una vez y viaja en la cabecera del PerfLog.
2. **Vetado por el equipo, no lo reintroduzcas**: cambiar el tone mapper, DPR
   adaptativo, detección de dispositivo, cadencia de sombras por defecto, capa
   alta de nubes, señales encendidas, reescribir la catenaria.
3. **Cielo y niebla comparten espacio de color.** La cúpula convierte a la
   salida y su banda baja ES la niebla (`atmosphere.ts`). Las nubes NO
   convierten: lo que tiñan con `horizonColor` pasa antes por
   `convertLinearToSRGB()`, o flotan grises contra su cielo.
4. **Material con niebla creado tarde = `withAtmosphere(material)`** antes de
   su primer dibujo. En dev `findUnhazed()` lanza con su nombre.
5. **Las estrellas siguen la oscuridad del cielo, no `nightFactor`**, que ya
   vale 1 en la hora azul.
6. **Una familia de estación es un fichero** en `src/game/stationkit/` y nada
   más (`docs/STATIONKIT.md`). El test carga todas las recetas y las pasa por
   el contrato en su estación real. La capa común (línea de borde, marcas de
   embarque, vallas, 駅名標 del maquinista) la pone el núcleo; Susukino, Nishiki
   y Nara solo reciben sustrato, nunca otra cubierta. Alegoría en el edificio
   y la viñeta, jamás en la marquesina; ningún símbolo religioso a menos de
   20 u del borde del andén; ninguna marca real; ninguna señal encendida.
7. **Lo que se construye antes que el kit pregunta por su huella**: postes,
   cables, árboles, casas y atrezzo no pueden pisar un edificio de estación.
8. **Suelo mineral ≠ hierba**: el moteado de valor sobre gris se lee como moho
   (`MINERAL_CALM`). El tono por distrito viaja en `aTerrOrg`/`aTerrMin`, no en
   el búfer de color, que las estaciones del año repintan.
9. **Idiomas**: inglés maestro y fallback, japonés y español
   (`src/i18n/`, `docs/tiendas/IDIOMAS.md`). Una clave que falte en un idioma
   es un error de compilación. El texto horneado en rótulos y cabina es
   diegético: no se traduce.
10. **Herramientas de tester solo con `?tester=1`** (`src/tester.ts`) y fuera
    del build de tienda. Elegir estación es función de jugador (botón en Pausa).
    En una **PWA instalada** la URL no llega (abre `start_url`, y en iOS no
    comparte almacenamiento con Safari): se activan con **siete toques en menos
    de cuatro segundos sobre la línea de versión de «Acerca de»**; otros siete
    las apagan.
11. **Un `if` sobre un uniform NO apaga el coste de un fragmento** (quinta
    tanda, `SISTEMAS-0.2.4.md` §22). La GPU aplana la rama y ejecuta los dos
    lados: el «hueco de ventana» de la fachada, dentro de `if (depthK > 0.0)`,
    costaba +9,8 % del frame en paradas de ciudad con su fusible apagado (8
    de 8 parejas contra lo publicado; encendido de verdad, +6,2 %).
    Lo que tenga que salir del frame sale del programa (un `#define`, como
    `FACADE_REVEAL`) o de la escena. Un fusible que promete «apagado no
    cuesta» se mide apagado.
12. **El coste se mide contra el árbol PUBLICADO servido al lado**, en parejas
    alternando el orden (worktree en otro puerto, misma sesión), no contra el
    propio árbol con los fusibles apagados; y se mide también donde el sistema
    llena el cuadro (fachadas: paradas de ciudad de noche), no solo en las
    poses de la regla. Nada más usando la GPU mientras tanto: un simulador de
    iPhone con el juego abierto falseó una serie entera.
13. **Qué novedad queda encendida lo decide el build INTEGRADO**: mirada a
    ciegas por grupo de fusibles (todo encendido contra el mismo build con un
    grupo apagado) más su coste. La paleta oscura del barrio pasó la revisión
    de su paquete y los jueces sin contexto la juzgaron PEOR que lo publicado.

**Ver sin navegador integrado.** El panel del navegador de la app está oculto
para la página (`document.hidden`): el juego se pausa solo y con HUD no se
puede capturar nada. `scripts/capture/shoot.mjs` (una PNG por pose) y
`scripts/capture/sheet.mjs` (hoja de contactos) conducen un Chrome headless por
CDP contra el dev (`http://localhost:5173/?canon&capture`). ⚠️ En el Mac de
Rubén **`127.0.0.1:5173` puede ser otro proyecto suyo**: usa `localhost`.

**Las dos sondas físicas** (Pausa → Rendimiento, con `?tester=1`): la nocturna
«🌿 Prueba gráfica» y «☀️ Prueba de mediodía» (13:00, despejado, con pase de
sombra). El coste de escritorio no certifica un teléfono.

**«×4» es un objetivo, no una etiqueta.** Solo se declara con las cuatro
lecturas del acta, los vetos limpios, el presupuesto y las dos sondas pasadas
(§2.5). Hasta entonces ningún texto de versión ni pantalla lo dice. Si una
sonda falla, la escalera de fusibles es la del acta C2 (`sky=lite` →
`terrain=lite` y `groundtone=off` → `air=legacy` → DPR fijo más bajo con
`?dpr=` → `frame=legacy` el último). NO son peldaños ni la cadencia de sombras
(vetada) ni `quality=low` (apaga varias cosas a la vez: no atribuye nada).

## Publicar

Ritual completo en la memoria del proyecto. Resumen: `npm test` +
`npx tsc --noEmit` + `npm run build`. **Nada de tocar cachés a mano**: el
`sw.js` y su generación se generan solos en cada build, ver la sección de
arriba. Push a `main` dispara `.github/workflows/deploy.yml` → Pages, que
ejecuta `npm test` ANTES del build. Verificar con
`gh run list --repo Ruben-Arconada/tokyo-loop --limit 1`.

**La versión la decide Rubén y vive en DOS sitios**: `package.json` y
`package-lock.json` (que la repite dos veces, en la raíz y en el paquete
`""`). Bumpear a mano solo el primero los deja descuadrados — se arregla con
`npm install --package-lock-only`.

**Numeración (decisión de Rubén, 2026-07-28)**: la etiqueta de sus chats y la
versión del código son **la misma** desde la 0.1.8 — antes iban por separado
(el código estaba en `0.2.0-rc.2`) y eso confundía. El camino es
0.1.8 → … → **0.4.9** → **0.5.0**, que será la primera para testers internos
y algún beta tester externo.

`assets/` y `experiments/` están fuera de git a propósito: **nunca `git add -A`**.
