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
   10/12 draws ni 50k tri. Los límites viven en `art021Contract.ts`.
   **Los personajes son SPRITES, todos** (decisión de Rubén, 2026-12-01: las
   figuras 3D de prueba se veían a la vez que los sprites). Las figuras
   híbridas de 0.2.1 (`HybridPassengers021`) salen apagadas y sin construir;
   `?npc3d=on` las devuelve solo para un A/B (y entonces vuelven a sprite fuera
   de 108 u y no pasan 6 draws/10k tri). No añadas un personaje 3D: un tipo
   nuevo de persona es una fila más de la hoja de `Passengers.ts`. Ver la
   sección «Personajes» más abajo.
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

La página de privacidad y el icono se precargan con revalidación HTTP.
Su contenido forma parte del identificador de generación. El plugin hornea
`CONTENT_NAMED` para que solo los ficheros con hash en el nombre puedan
reutilizar directamente la caché HTTP.

Las grabaciones antiguas de Apple se retiraron de Pages y de tiendas.
Al restaurar versiones antiguas conserva la retirada de `public/audio/pa/`,
la lista de archivos permitidos en Vite y la respuesta 410 del worker.
Consulta `LICENSES.md` antes de distribuir nuevos audios.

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
   `yamanote-lang`) y, si no hay, el del dispositivo — **toda su lista**
   (`deviceLanguages()` lee `navigator.languages`, no solo
   `navigator.language`), con las mismas reglas que `resolveLocale` de
   `src/i18n`: un móvil en catalán con español de segundo jugaba en español y
   recibía los avisos en inglés. Es un espejo, no un import (el cascarón no
   puede depender del paquete que puede haber fallado); `test/boot.test.ts`
   cruza las dos resoluciones. Sus estilos `boot-*` van inline en
   `index.html`: tienen que estar antes de que llegue ninguna hoja.
7. **Build de tienda**: `npm run build:store` → `dist-store/`, con
   `VITE_STORE_BUILD=1`, `base: './'` y SIN service worker (ni emitido ni
   registrado). El propio build falla si se le cuela una ruta `/tokyo-loop/` o
   un `navigator.serviceWorker`. Lo que sea solo-web va detrás de
   `import.meta.env.VITE_STORE_BUILD !== '1'`. `npm run build` (Pages) no cambia.
   Como nadie lanza el build de tienda hasta el día de empaquetar,
   `test/buildFlavours.test.ts` construye LOS DOS sabores en memoria dentro de
   `npm test` (que el deploy ejecuta antes de construir): el guard corre en
   cada push, no solo cuando alguien se acuerda.
8. **Pausa, Ir a una estación (solo DEV) y Atmósfera detienen la marcha**. Los tres
   pasan por `UI.holdGame()` y `src/ui/pauseHold.ts`. Abrir Atmósfera desde
   Pausa deja el menú debajo y cerrar el panel devuelve el foco al botón.
   Desde el reloj, «Listo» vuelve a la cabina. La previsualización actualiza
   la escena con tiempo cero y mantiene detenidos el tren y su horario.
   Las teclas actúan sobre el diálogo activo. Al ocultarse la página o
   perderse el contexto, `openPauseMenu` conserva la pausa incluso si cierra
   una hoja por debajo. `removeDialog` mantiene el foco en el diálogo superior.
9. **`Game` no decide por el motor qué suena en pausa**
   (`src/game/pauseAudio.ts`). No descarta una petición de audio porque el
   juego esté parado o la página oculta —el motor la aparca y la suelta al
   reanudar; descartarla dejaba sin melodía toda la parada si se pausaba
   durante el carillón de apertura—, y el fotograma que pausó desde dentro
   de sí mismo (el final de una sonda) no llama a `audio.updateAmbient`,
   que toma cualquier fotograma como prueba de que el juego corre y
   levantaba la pausa detrás del menú. Y en el motor, lo que no deba sonar
   con el reloj de audio parado se pregunta en `playAnnouncement`, la única
   puerta por la que pasa todo anuncio: iOS deja el contexto `interrupted`
   con la página visible (una llamada) y cada parada apilaba su campanilla
   en el instante congelado. `suspended` en el primer arranque NO es eso:
   la fanfarria de bienvenida depende de ello.

## 🚦 Lo que el HUD aconseja se contesta con el tren de verdad

El consejo de velocidad con carril mojado o nevado es **por estación de
destino**: `railAdvisoryKmh(track, cond, estación)` en `Train.ts` toma el
publicado (65 / 55) como techo y lo baja de 5 en 5 hasta que B5 desde la
baliza de 250 u no se pasa ESA estación. Hoy solo baja Shirakawa-go (45 /
35): la cifra de llano hacía saltársela a quien obedecía al HUD, porque la
pendiente se suma después del freno ya recortado por la adherencia. Lo
contesta el integrador real (un `Train` desechable), así que no hay fórmula
que mantener al día; se pide por evento (cambio de carril, salida, estación
saltada, salto) y se guarda, nunca por fotograma. La pista de una sola vez
(`hint.rail.*`) cita esa misma cifra con `{kmh}`: escrita a mano en la
frase contradecía al chip justo camino de Shirakawa-go. Cambiar la vía, los
topes de adherencia o la pendiente mueve el consejo solo, y
`test/railAdvisory.test.ts` recorre las 30 estaciones. Una cifra nueva que el
HUD dé como instrucción de conducción nace igual: simulada donde se va a
usar, no calculada una vez en llano. Detalle y lo que quedó sin tocar (el
tren siempre lleno, la cola que sube entera, el cielo de la sonda) en
`docs/panel-equipo/vuelta-16/`.

**Los índices de `Train` no son «dónde estoy»** (vuelta 17).
`currentStationIndex`/`targetStationIndex` solo se mueven al SALIR de un
andén, al saltárselo o al saltar con la hoja (`jumpToApproach`): durante
toda la parada el «destino» sigue siendo la estación del andén. Megafonía, horario, consejo de carril, la pantalla de la
cabina («次は NEXT …») y las píldoras del HUD los leen así, y por eso
coinciden entre sí — con un precio conocido: parado en un andén, la píldora
«parada actual» nombra la estación ANTERIOR. Se intentó arreglar solo en el
HUD (actual = el andén, siguiente = la de después) y se retiró tras jugarlo:
contradecía a la pantalla de la cabina y al chip de carril, que siguen
diciendo la del andén, y en apaisado —donde solo queda una píldora— el
nombre de la estación en la que estás desaparecía del HUD. Cambiarlo es
cambiar las tres superficies a la vez y es decisión de Rubén; parche y
capturas en `docs/panel-equipo/vuelta-17/`. Las notas de la tira se borran
al empezar vuelta (`src/game/lapResults.ts`: al salir de Tokio, o al pasarlo
de largo antes de pintar su rojo); el salto con la hoja no borra nada.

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
   se lee una vez en desarrollo y viaja en la cabecera del PerfLog.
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
10. **Herramientas y salto de estación solo en el servidor de desarrollo**
    (`src/tester.ts`). La hoja se abre en Pausa. Ni Pages ni tiendas ofrecen
    las sondas, el comparador de melodías, la tecla P o el salto. En DEV,
    `?tester=0` deja comprobar el menú de jugador durante esa visita.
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
    iPhone con el juego abierto falseó una serie entera. Y la etiqueta de
    commit de un servidor de desarrollo se calcula al ARRANCAR: reinícialo
    después de un commit o demuestra el árbol servido por contenido (dos
    árboles medidos lado a lado llevaron la misma etiqueta, y era la de un
    tercero).
13. **Qué novedad queda encendida lo decide el build INTEGRADO**: mirada a
    ciegas por grupo de fusibles (todo encendido contra el mismo build con un
    grupo apagado) más su coste. La paleta oscura del barrio pasó la revisión
    de su paquete y los jueces sin contexto la juzgaron PEOR que lo publicado.
14. **Un número que es entero mucho tiempo y fraccionario después nace
    double** (`doubleFields()`, `src/game/doubleFields.ts`). V8 guarda un
    campo como lo vio nacer: la urbanidad valía exactamente 1 media vuelta y
    su primera fracción —al entrar el ojo en un distrito de bullicio 0,9—
    reescribió el mapa del objeto y tiró en un fotograma el código optimizado
    de ~35 funciones (la llegada a Nagoya; lo mismo pasaba en el primer túnel,
    al anochecer y en la primera parada). Esos eran los «picos» de
    `Passengers.update`: ni recolector ni bucles O(n²), que es lo que se dijo
    dos veces sin medirlo. Un campo así entra en la lista de su objeto y en
    `test/doubleFields.test.ts`, que comprueba con `%HaveSameMap` que el mapa
    no cambia y falla si se quita la guarda. Dos límites declarados: está
    medido solo en Chrome (V8) — en el iPhone (JavaScriptCore) está sin
    demostrar —, y quita la tormenta, no los picos sueltos (más de la mitad
    no tiene ningún evento de V8 detrás). Y una trampa del método: el stdout
    de Chrome por tubería llega por bloques y con segundos de retraso; para
    casar una línea de `--trace-deopt` con su fotograma se lee por pty (así
    se atribuyó una tormenta al fotograma equivocado).

**Ver sin navegador integrado.** El panel del navegador de la app está oculto
para la página (`document.hidden`): el juego se pausa solo y con HUD no se
puede capturar nada. `scripts/capture/shoot.mjs` (una PNG por pose) y
`scripts/capture/sheet.mjs` (hoja de contactos) conducen un Chrome headless por
CDP contra el dev (`http://localhost:5173/?canon&capture`). ⚠️ En el Mac de
Rubén **`127.0.0.1:5173` puede ser otro proyecto suyo**: usa `localhost`.
⚠️ **Un Chrome headless SUENA por los altavoces.** En cuanto un guion arranca
la partida (o navega al build de producción y toca «empezar») el audio del
juego sale de verdad — le pasó a Rubén en mitad de una reunión (2026-12-03).
Los dos guiones lanzan Chrome con `--mute-audio`; cualquier guion propio que
abra un Chrome por CDP tiene que llevarlo también.

**Las dos sondas físicas** (Pausa → Rendimiento en desarrollo): la nocturna
«🌿 Prueba gráfica» y «☀️ Prueba de mediodía» (13:00, despejado, con pase de
sombra). El coste de escritorio no certifica un teléfono.

**«×4» es un objetivo, no una etiqueta.** Solo se declara con las cuatro
lecturas del acta, los vetos limpios, el presupuesto y las dos sondas pasadas
(§2.5). Hasta entonces ningún texto de versión ni pantalla lo dice. Si una
sonda falla, la escalera de fusibles es la del acta C2 (`sky=lite` →
`terrain=lite` y `groundtone=off` → `air=legacy` → DPR fijo más bajo con
`?dpr=` → `frame=legacy` el último). NO son peldaños ni la cadencia de sombras
(vetada) ni `quality=low` (apaga varias cosas a la vez: no atribuye nada).

## 🧍 Personajes: todos sprites, y vivos (decisión de Rubén, 2026-12-01)

Detalle, medidas y lo que quedó sin hacer en **`docs/SISTEMAS-0.2.4.md` §23**.
Rubén pidió tres cosas: nada de figuras 3D (se veían a la vez que los
sprites), que la gente se mueva («bullicioso en ciudad, algo más sosegado en
rurales») y los colegiales de gorra amarilla y ランドセル. Cuatro fusibles:
`?npc3d=on`, `?npclife=off`, `?kids=off` y `?walkaround=on` (el rodeo de
quien sube y baja: construido y apagado hasta que alguien lo juzgue a ojo en
el build integrado). Con `npclife` y `kids` apagados la calle es la publicada
**al número** (`test/fixtures/streetLife-5d231f7.ts`).

1. **Una persona es una fila de la hoja**, no una malla. Todo —colas, empleado,
   calle, niños— sale en UN draw instanciado de `Passengers.ts` (más el de las
   sombras). Las filas de los niños van DESPUÉS de la del empleado
   (`KID_ROWS`): insertar una fila en medio mueve a todos los publicados.
2. **Estar de pie es el balanceo del sombreador** (`MODE_IDLE`), como en lo
   publicado; la vida (mirar, girarse, medio paso, paso, paseo) va ENCIMA. La
   primera versión cambió el balanceo por una pose fija de CPU y las colas
   quedaron más quietas que antes: justo lo contrario de lo pedido.
3. **Un andén solo vive donde el ojo lo ve** (centro a < 160 u y en el
   encuadre); fuera se asienta una vez y no escribe nada. Y **cada escritura
   de `aOffset`/`aData`/`aMisc` marca su bloque** (`UploadRanges`): nunca
   `needsUpdate` del búfer entero — la primera versión lo subía entero en el
   92 % de los frames de un viaje (7,8 KB de media; lo publicado, en el 65 %).
   Una escritura que no marca su rango se queda en memoria y no se dibuja; el
   test de subidas compara GPU contra CPU.
4. **Un paseo es una reserva**: un paso o paseo solo se da si todo su
   recorrido guarda `PLATFORM_LIFE.room` de los demás. Al llegar el tren todos
   vuelven a su plaza: la coreografía de embarque es la publicada y sube al
   tren exactamente quien se veía esperando.
5. **El bullicio lo da el distrito de la zona** (`streetBustle(estación)`,
   tabla `STREET_BUSTLE`), no la urbanidad del audio — y **con vida ninguna
   calle queda más vacía que la publicada** (錦市場 es un mercado en un
   distrito 下町: lleva su excepción). Lo rural no es «nadie»: es el camino
   pegado a la valla del corredor, poca gente, despacio, y casi nadie de noche.
6. **Nadie aparece ni se va a la vista**, tampoco un niño: una fila se va
   entera por el extremo que la cabina no ve. Y **nadie detrás de un 石垣**:
   desde la cabina solo asomaba la cabeza deslizándose por el remate. Mejor
   nadie que cabezas flotando (Kiyomizu y Shirakawa-go se quedan como en lo
   publicado: sin gente en la calle).
7. **Los colegiales salen a su hora** del reloj del juego (6:45–9:15 y
   14:00–17:15; entre medias una 遠足 con dos maestros en parte de las zonas;
   ninguno de 19:00 a 6:30). La fila elige caminos que la cabina VE y donde
   cabe andando; donde no hay ninguno, esperan juntos (集合場所).
8. **Las PLAZAS son mundo sembrado** (flujo `street-life`); **quién las ocupa
   es dinámico** y no se siembra. No mezcles los dos: un dado nuevo en el plan
   rebaraja la calle publicada.
9. **Se mira en movimiento y con el reloj corriendo.** El arnés teletransporta
   y congela la hora: sin avanzar el tiempo no hay vida que juzgar. La medida
   fiable de «se ve» es POR RAYO (`data-npc` → `calle.aLaVista` no lo es).
   Y ojo: **parado en cabina la cola queda al lado del tren, detrás del
   maquinista** (igual que en lo publicado) — la vida del andén se ve llegando,
   o desde la cámara de andén o la exterior.
10. **Lo que se planta en un andén se declara como obstáculo.** La vida del
    andén solo esquiva lo que le llega por `setPlatformObstacles`: el kit lo
    entrega solo, los pases de arte (Susukino, Nishiki, Nara) por
    `artPlatformObstacles()` de `artStations.ts`. Una columna, banco o
    máquina nueva que no pase por ahí es invisible para la cola — un paso
    acababa dentro del pie de una columna de marquesina y nadie lo vio hasta
    que un medidor lo tomó por un banco.
11. **A un niño se le ve entero o no se le ve.** Un colegial mide 0,7 de un
    adulto: detrás de un bloque bajo, del bordillo de la valla o del propio
    andén solo asoma la gorra amarilla, y eso es lo primero que se veía al
    abrir el juego en Tokio. El plan vela plaza a plaza (`lowAcross`, con la
    planta real de cada caja) y los niños se quedan en el tramo sin velo más
    largo de su camino. El precio está declarado: menos caminos de fila (330
    → 213) y dos zonas sin niños. No lo «arregles» relajando el velo.
12. **La batería entera cabe en un minuto, y así se queda.** Los tests de la
    calle llegaron a tardar 8,5 min (un solo test barría 358 s) y el
    despliegue ejecuta `npm test` antes de construir. Un barrido largo
    —muchas semillas, muchas horas, todo el anillo— es una MEDIDA: vive en
    un guion aparte y deja su cifra en `docs/rc/`; en `test/*.test.ts` va el
    caso mínimo que falla sin la guarda (compruébalo quitándola). El velo con
    rejilla se prueba con `test/support/veilWorld.ts`: un mundo de muros
    contestado por columnas no llega a ese camino. Los cuatro barridos largos
    de la vida de la calle (apartarse, tramo sin lado libre, vuelta a casa, ir
    y venir de grupos) viven en `scripts/measure/npcSweeps.ts`
    (`node --experimental-strip-types scripts/measure/npcSweeps.ts all`, sale
    con código 1 si algo se rompe): **relánzalo cuando toques la clase
    `StreetLife`**, que `npm test` ya solo ejerce el caso mínimo. Con eso la
    batería bajó de 54–57 s a 28–32 s con la máquina en reposo (por encima
    del minuto con la máquina cargada era donde estaba antes). **Y un test
    que espera a que algo ocurra por azar se siembra**: «llegando, como mucho
    medio paso» fallaba 1 de cada 200 veces, dentro de la batería que el
    despliegue ejecuta antes de construir.
13. **Quien se para, se aparta o nace, mira antes quién está ahí.** La vida
    añadió paradas y apartados que no preguntaban por nadie, y la medida
    final encontró gente dibujada encima de gente (123 pares en 30 casos;
    lo publicado, 11). Toda parada o apartado nuevo pasa por las guardas de
    la calle (los campos `followGap`, `stopRoom`, `narrowRun` y `groupWalk`
    de `STREET_LIFE` y los métodos `sideTaken` y `keptAhead` de
    `StreetLife`) y nace con un test que falla sin ella. Y se
    mide **dentro de una misma tanda intercalada**: el mismo árbol dio 4 y
    15 pares en dos tandas distintas.
14. **El plan de la calle está congelado en
    `test/support/streetPlanReference.ts`.** Una optimización lo deja
    idéntico; un cambio deliberado del plan regenera ese fichero y lo dice.
    Y la rejilla solo queda apuntada en el estático `ObstacleGrid.asked`
    dentro de la ventana `ObstacleGrid.listen` de `planStreetSpots`, que la
    lee y la suelta en el acto: un estático que la retenga cuesta 15 MiB en
    producción. Pasó con `?street=off`, que cuelga los 袖看板 de la rejilla
    y no planifica nada — `blocked()` la apuntaba en cada llamada y nadie la
    soltaba. Quien pregunte a la rejilla fuera del plan no enciende `listen`.
15. **Un colegial no cambia de ropa a la vista con el tren en marcha.** En el
    andén el relevo de noche solo ocurre con el ojo quieto y pasadas las
    20:00 (`schoolLate`), igual que en la calle; el corte de vista es
    `KID_DRESS_SIGHT` (220 u), no el corte de sprites.
16. **«Solo gorra» se decide por píxeles, y un «≥ 5 s» dice si es seguido.**
    La silueta de un colegial termina a 0,728·h: un rayo de «gorra» tirado a
    0,94·h apunta al aire y da falsos positivos sistemáticos (el 8 % de las
    muestras del arranque de Tokio; por píxeles, 25 de 26 eran el niño casi
    entero). Y los pares «a < 0,4 u durante ≥ 5 s» de las medidas son tiempo
    ACUMULADO dentro del caso, no seguido: dilo siempre.
17. **Lo que queda en la calle está casi todo en Nara**: caminantes
    confinados entre el final de un camino y una fila de niños en reposo, que
    van y vienen en 2–3 u y a ratos se pisan (declarado en el informe, D1 y
    D2). Quien toque `turnGroups`/`passBy` mira primero ese caso. **La rama
    que lo atacaba con un estado «acorralado» está archivada**
    (`rc/npc-v13-calle`): cuatro revisiones seguidas le encontraron un
    mecanismo nuevo cada una y, a ciegas, nadie vio la mejora (informe §10.4
    y §10.5). No la resucites: si se vuelve a ese caso, que sea con una regla
    de una línea y su test, no con otra máquina de estados.
18. **Dos figuras juntas en una captura no son un fallo hasta medir su
    distancia en el mundo.** De cinco cosas que cinco jueces vieron en lo
    publicado, tres eran la cámara: un plantado 6 u por delante de un corro,
    una pareja en fila a 1,5 u por un camino que apunta a la cabina, y la
    misma persona de frente y de perfil (dibujo de la hoja, no un relevo).
    El volcado de plazas fotograma a fotograma con los dados sembrados lo
    separa en minutos (`docs/panel-equipo/vuelta-13/`).
19. **Quien se para donde no hay lado libre mira si viene alguien
    (`comingThrough`, vuelta 14).** Un adulto solo no se para en un tramo
    sin lado libre si otro adulto, pareja o grupo que anda por su camino
    —por detrás o de frente— llegaría antes de que acabe la parada MÁS
    LARGA posible; lo reintenta al segundo. Cuenta como «viene» a
    cualquiera que ande por su camino aunque en ese momento esté parado o
    esperando (`pauseT`, `hold`, `crossWait`): por eso hay caminantes que
    pasan el minuto entero sin pararse en un camino concurrido (Takayama
    13:00: 16 caminantes en 300 casos de 68 s). La ventana es la más larga a
    propósito: la «exacta» (la parada ya sorteada) recupera paradas pero
    devuelve una pareja encimada ≥ 5 s con otro juego de semillas (probada
    y no adoptada; el parche está en `docs/panel-equipo/vuelta-14/`). Los
    niños no cuentan: una fila que llega es de `makeWay`. El precio está
    declarado —en lo rural se ve pararse a un 15–20 % menos de gente, y
    en Nagoya, con el tren en marcha o a otras horas, un 10 % menos
    (0,89–0,90); y los cruces momentáneos suben un 11–25 %, porque quien
    antes se paraba se cruza andando con el que viene— y a simple vista en
    un teléfono el arreglo no se nota: se ve ampliando la calle. No tiene
    fusible propio: su freno es `?npclife=off`, que apaga toda la vida y
    en una PWA instalada no llega; retirarla es revertir un commit. Cada
    término de la guarda tiene su caso sembrado en
    `test/streetOverlap.test.ts`; quien la toque comprueba que sus
    mutantes siguen muriendo. **Los corros de Nara se quedan como están**:
    la rama que quitaba los pasos «hacia un amigo» (`rc/npc-v14-corros`)
    está archivada, porque los pasos a un lado ocupan su sitio y por
    píxeles los niños se tapan igual o más. No la resucites. Y **el
    caminante atascado en el extremo del camino 1018**
    (girándose sobre un plantado del plan, hasta 15 s seguidos uno dentro
    de otro y casi 19 s en pantalla con el tren entrando a 40 km/h) **ya
    estaba en lo publicado**: es deuda del plan, no de esta guarda. Ese
    camino está **entre Kanazawa y Takayama** (su extremo, a 75 u de la
    cabina parada en Kanazawa y a unas 129 u del centro de Takayama): en
    el juego se ve, sobre todo, llegando a Kanazawa.
20. **Hacer girar a la fila de colegiales ante un caminante encerrado
    quita el atasco del 1018 en las medidas y se ve peor (vuelta 15):
    tres ramas archivadas** (`rc/npc-v15-extremo`, `rc/npc-v15b`,
    `rc/npc-v15c`). La segunda cumplió su regla en tasas —episodios de
    atasco a la vista 234 → 78 en cuatro barridos— y perdió la mirada a
    ciegas 8 votos a 28: tras girar, la fila echa a andar hacia los
    adultos que venían detrás y se mete entre ellos; en lo publicado
    espera junto al poste. No las resucites. Que la salida sea tocar al
    caminante (que no se gire) y dejar a la fila esperando es una
    hipótesis sin probar. Y dos reglas de método que salieron de ahí:
    **las métricas de encimado no ven una fila andando entre adultos**
    —por distancia el candidato tenía menos gente encimada y se veía
    peor—, así que un cambio de conducta de la calle **se mira a ciegas
    antes de gastar rondas de medida**; y si actúa en pocas llegadas,
    **las escenas se buscan por el hecho** (un árbol instrumentado y las
    semillas donde la regla actúa a la vista), no al azar ni por un
    criterio de defecto: la primera mirada tenía 14 escenas y la regla
    actuaba en una. `docs/panel-equipo/vuelta-15/`.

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
