# Vuelta 17 (2026-12-12): segunda caza de fallos, y un arreglo retirado tras jugarlo

Sigue la línea que eligió Rubén («seguir solo con fallos»): nada gráfico,
ningún fusible nuevo. Tres frentes:

1. **El service worker aplazado en la vuelta 16** — arreglado y probado
   navegando de verdad.
2. **Una segunda caza** en cuatro zonas que la vuelta 16 no miró a fondo
   (puntuación, mandos, tren y tira de la línea, opciones y sondas): diez
   hallazgos, ocho confirmados y dos que son diseño. **Seis arreglados**
   —dos de ellos (el 2 y el 6 de la tabla) cambian lo que se ve y el
   refutador los dejaba a criterio de Rubén: van arreglados, y conviene
   que los mire—; otro es decisión suya y otro (solo de tester) queda
   declarado.
3. **El rótulo «parada actual» del HUD** — visto de paso en la vuelta 16.
   Se arregló, pasó tests, revisión a la contra y mutantes… y **se retiró
   al verlo en el juego real**, porque contradecía a otras dos superficies.
   Queda como decisión de Rubén, con el parche y las capturas guardados.

Lo que devolvió cada agente: [CAZA.json](CAZA.json),
[ARREGLOS.json](ARREGLOS.json) y [COMPROBACION.json](COMPROBACION.json).

## 1. Cómo se hizo

- **Caza**: cuatro buscadores, uno por zona, y cuatro refutadores a la
  contra. Un hallazgo solo cuenta si el refutador lo confirma por su
  cuenta: con un test propio sobre el código real donde se pudo
  (puntuación, botón de emergencia, selector de calidad) y con una traza
  citada línea a línea donde hace falta DOM o WebGL. Los buscadores
  descartaron ellos mismos 56 sospechas antes de entregar.
- **Arreglos**: un ingeniero por zona de ficheros, con la regla de siempre
  (el arreglo mínimo y un test que falla sin él), y un revisor a la contra
  por arreglo, que lo deshace en una copia y mata mutantes. La segunda
  tanda trabajó en copias y entregó parches, para no pisarse.
- **Juego real**: un Chrome sin sonido conducido por CDP, un agente detrás
  de otro (nunca dos navegadores a la vez). Y un último revisor del diff
  entero, buscando lo que no ve quien mira un arreglo cada vez.

Ritual antes de publicar: `npm test`, `npx tsc --noEmit` y `npm run build`
(cifras al final, §6).

## 2. El service worker (aplazado en la vuelta 16)

**Qué pasaba.** La generación de la caché se calcula con el CONTENIDO de
los ficheros de nombre fijo (las locuciones `.m4a`, la página de privacidad
y el manifest), pero al instalar se pedían en el modo por defecto, a través
de la caché HTTP. Pages los sirve con `max-age=600`: a quien había abierto
el juego en los diez minutos anteriores a un despliegue, la generación
nueva se le guardaba con los bytes VIEJOS — y así se quedaban, también sin
red, hasta el despliegue siguiente.

**Arreglo.** Esos ficheros y el manifest se piden con `cache: 'no-cache'`
(revalidan con el servidor; con ETag igual, un 304 sin cuerpo), como ya
hacía `index.html`. Es `no-cache` y no el `reload` que anunciaba el acta
16: revalidar es más barato que volver a bajar dieciocho locuciones en cada
actualización. Los bundles con hash en el nombre siguen en modo por
defecto y no se vuelven a descargar. El plugin hornea la lista
`CONTENT_NAMED` (lo que sale de Rollup); todo lo que NO está en ella se
revalida, así que un fichero fijo añadido mañana nace protegido.

**Probado navegando de verdad** (servidor propio que imita `max-age=600`
con ETag, puede fallar, cortar y colgarse; Chromium headless):

| Caso | Resultado |
|---|---|
| Instalación | Una caché de proyecto, 25 entradas, todas con el sha de `dist/` |
| Sin red | Abren el juego, la privacidad y `?seed=x` (mismo documento) |
| Actualización | La generación nueva sustituye a la vieja; sin red sirve la nueva |
| Interrumpida (bundle con 500, y un `.m4a` cortado) | La caché a medias no aparece en ninguna muestra; la vieja queda entera y sirve sin red |
| Conexión colgada | El juego abre desde la copia a los ~3,0 s |
| **Caché HTTP fresca** (el fallo) | Los tres ficheros cambiados llegan al servidor con `If-None-Match` y se guardan los bytes nuevos; los otros 17 `.m4a`, 304; ningún bundle se vuelve a pedir |
| Control con el worker publicado | Guarda los bytes VIEJOS en los tres: la prueba discrimina |
| Vecinos del origen | Las cachés `abismo-v1` y `abismo2-v1` siguen intactas |

**Sin comprobar**: Safari/iOS (WebKit), que es donde vive la PWA instalada
— `cache.addAll` con `Request` en modo `no-cache` solo está visto en
Chromium—; Firefox; Pages real (su ETag y su CDN); una interrupción justo
en el manifest o en la privacidad, o un 500 sobre `index.html`; y una
caché HTTP ya caducada (todo ocurrió dentro de los diez minutos, que es
el escenario del fallo).

Vistos de paso, no son de este cambio: Chromium tardó unos 50–57 s en
pedir el `sw.js` nuevo tras la navegación (también con el worker
publicado); la navegación del worker puede contestarse desde la caché
HTTP, así que durante esos diez minutos un despliegue tampoco «aterriza»
en la primera carga (el worker nuevo sí se instala bien); y con la semilla
`?seed=colgado` el juego escribe un `console.error` del tendido
(«poleLayout(utility): 1 vanos de hilo atraviesan la carcasa de una
estación»): un fallo de trazado con esa semilla, sin investigar.

## 3. La segunda caza

| # | Hallazgo | Veredicto | Qué se hizo |
|---|---|---|---|
| 1 | Con Atmósfera abierta el tren sigue en marcha, pero **Space no frena**: pulsa el botón enfocado y la hora salta a «amanecer» | Confirmado | **Arreglado** (§3.1) |
| 2 | Con Atmósfera abierta, ocultar la página abre la Pausa DEBAJO: al volver, los botones de hora no hacen nada | Confirmado | **Arreglado** (§3.2), junto con el orden visual que la vuelta 16 dejó declarado para la hoja de estaciones |
| 3 | Durante una sonda, el reloj y el chip de cámara siguen vivos: el log sale con una escena que no fue | Confirmado (solo tester) | **Arreglado** (§3.3) |
| 4 | La racha «🔥xN» sigue en pantalla tras saltarse una estación si la penalización sale 0 | Confirmado (0 de 6000 en juego normal; solo saltando atrás con la hoja) | **Arreglado** (§3.4) |
| 5 | El botón de freno de emergencia en pantalla no responde a Enter ni a un click sin puntero | Confirmado | **Arreglado** (§3.5) |
| 6 | Las notas de la tira de la línea no se borran al terminar la vuelta | Confirmado | **Arreglado** (§3.6) |
| 7 | El marcador se mueve con cifras que ningún aviso nombra (+40 en hora, hasta −90 por retraso, hasta −60 por dejar gente) | Confirmado | **Decisión de Rubén** (§5.2) |
| 8 | El selector de calidad marca el nivel guardado, no el que corre, con `?quality=` o `?canon` | Confirmado (solo tester/desarrollo) | Declarado, sin tocar (§5.4) |
| 9 | «Ir a una estación» deja repetir una parada y borra el retraso | **Es diseño** | Decisión de Rubén si quiere que cueste (§5.3) |
| 10 | Con Atmósfera abierta no se puede conducir (el panel tapa los mandos) | **Es diseño** (declarado; un toque fuera lo cierra) | La mitad de teclado se arregló con el nº 1 |

### 3.1 Las teclas de conducción detrás de Atmósfera

La valla que impide que las teclas lleguen al tren con un diálogo abierto
nació para la Pausa. Atmósfera es el único diálogo que NO para el juego, y
la heredó: con el panel abierto, Space activaba el botón enfocado (el
primero: «amanecer») en vez de frenar. Ahora `routeDriveKey`
(`src/ui/pauseHold.ts`) distingue tres casos — sin diálogo, diálogo «vivo»
(Atmósfera) y diálogo que retiene — y detrás de Atmósfera las teclas
conducen y NO pulsan el botón: la pulsación se cancela en keydown y en
keyup (un `<button>` contesta a Space al soltar). Tab, Enter y Escape
siguen siendo del panel. Tests: `test/dialogKeys.test.ts`.

### 3.2 La Pausa abierta por código ya no queda debajo

`openPauseMenu` (página oculta, contexto WebGL perdido, fin de sonda) abre
el menú y después cierra lo que hubiera debajo: la hoja «Ir a una
estación» abierta desde el HUD y el panel de Atmósfera. Todos los overlays
comparten z-index y el menú va antes en el DOM, así que quedaba dibujado
debajo y el primer Escape parecía no hacer nada. Si el menú YA estaba
abierto (la hoja abierta desde la propia Pausa) no se toca nada: ese caso
no tenía fallo. `removeDialog` quita un diálogo que no es el de arriba sin
robarle el foco al de arriba. Tests: `test/pauseHold.test.ts`.

**Cambia lo que se ve**: al volver a la app con Atmósfera o la hoja
abiertas, ya no están; queda solo la Pausa.

### 3.3 Una sonda se cancela si el tester cambia la escena

Hora, estación del año, clima, «automático» y cámara, cuando los toca el
jugador, pasan por `Game.byPlayer` (`src/game/probeGuard.ts`): si hay una
sonda corriendo se cancela ANTES de aplicar el cambio — así la
restauración de la sonda no pisa lo elegido — y el aviso dice por qué
(«…cambió la escena o la cámara», clave de tester nueva; el japonés es
mío, sin revisor nativo, y solo lo ven testers). Los caminos de la propia
sonda no pasan por ahí. Tests: `test/probeGuard.test.ts`.

### 3.4 La racha desaparece al saltarse una estación

`onMissed` solo refrescaba el marcador si la penalización era > 0.
`skipRefreshesScore` (`src/game/skipScore.ts`) lo refresca también cuando
había racha. Tests: `test/skipScore.test.ts`.

### 3.5 El freno de emergencia responde a Enter

El botón solo escuchaba `pointerdown`. Ahora atiende también un `click`
**sin puntero** (`detail === 0`: Enter, o una tecnología de asistencia): el
toque sigue frenando al apretar, y el click que llega al soltar el dedo se
ignora — si no, mover la palanca con otro dedo mientras se suelta el botón
la devolvería a EB. Tests: `test/ebrakeActivation.test.ts`.

### 3.6 Las notas de la tira se borran al empezar vuelta

`startsNewLap` (`src/game/lapResults.ts`): se borran al SALIR de Tokio
—durante la parada se sigue viendo la vuelta entera— o, si Tokio se pasa
de largo, justo antes de pintar su rojo. El salto con la hoja no borra
nada. Tests: `test/lapResults.test.ts`.

**Cambia lo que se ve**: en la segunda vuelta la tira empieza limpia.

## 4. «Parada actual»: arreglado, revisado… y retirado

**El hecho.** `Train` solo mueve sus índices de estación al SALIR de un
andén, al saltárselo o al saltar con la hoja (`jumpToApproach`). Durante
toda la parada el «destino» sigue siendo la
estación del andén, y la píldora «PARADA ACTUAL» nombra la anterior:
parado en Kiyomizu viniendo de Uji, el HUD dice «Uji / Kiyomizu».

**El arreglo que se hizo.** Un módulo puro (`hudStations.ts`): en los tres
estados de andén, actual = el andén y siguiente = la de después. Doce
tests, revisión a la contra, los nueve mutantes del revisor muertos (tres
de ellos solo tras añadir los tests que pidió) y 38 814 fotogramas
muestreados en el juego sin una sola incoherencia entre píldoras, puntos y
barra.

**Por qué se retiró.** Jugado, el HUD quedó coherente consigo mismo y en
contradicción con el resto de la pantalla:

- la **pantalla de la cabina** sigue diciendo «次は NEXT KIYOMIZU» durante
  toda la parada, al lado de una píldora que dice «NEXT Shirakawa-go»;
- el **chip de carril mojado** da la cifra de la estación del andén (≤65)
  mientras «siguiente» ya nombra otra (≤45), y salta al arrancar;
- en **apaisado** solo queda una píldora, la de «siguiente»: el nombre de
  la estación en la que estás **desaparece del HUD** (antes salía, aunque
  bajo la etiqueta «次は»).

Antes del cambio las tres superficies nombraban la misma estación (las
píldoras y la cabina, visto en las capturas; el chip, por lectura del
código: no se midió en el árbol de antes). El
arreglo cambiaba un fallo de etiqueta por tres contradicciones, una de
ellas en el modo en que se juega en el móvil. Arreglarlo bien es mover las
tres superficies a la vez (y decidir qué enseña la píldora única del
apaisado), y eso es diseño: decisión de Rubén (§5.1).

Guardado: [hud-parada-actual.patch](hud-parada-actual.patch) y las cuatro
capturas `hud-antes-*` / `hud-despues-*` de esta carpeta.

**La lección de método**: tests, revisor y mutantes comprobaron que el
cambio hacía lo que decía; ninguno podía ver que lo que decía chocaba con
un panel dibujado por otro código. Lo vio quien lo jugó. Es la regla de
siempre —lo que cambia lo que ve el ojo no se publica sin mirarlo en el
juego— y esta vez evitó publicar una regresión.

## 5. Decisión de Rubén (sin tocar)

### 5.1 Qué nombra «parada actual» con el tren parado

Hoy: la estación anterior (la etiqueta miente; todo lo demás coincide).
Opciones: (a) dejarlo; (b) mover a la vez las píldoras, la pantalla de la
cabina y el chip de carril, y en apaisado enseñar el andén actual mientras
se está parado; (c) solo cambiar el texto de la etiqueta («última parada» /
«desde»). El parche de §4 es la mitad de (b).

### 5.2 Avisos de puntuación sin cifra

El aviso de parada dice sus puntos («Good stop +60»), pero después el
marcador suma 40 por llegar en hora o resta hasta 90 por retraso, y el
aviso de puntualidad («En hora», «Tarde +21s») no lleva puntos; igual el
−hasta 60 por cortar un embarque. El marcador no cuadra con lo que dicen
los avisos. Arreglo: añadir «+N / −N»
al final de esos dos avisos, como ya hace el de estación saltada. Cambia
lo que se lee en casi todas las paradas.

### 5.3 «Ir a una estación» no cuesta nada

Saltar deja volver a puntuar una parada y borra el retraso acumulado. Es
lo que la función promete («empezar en cualquier sitio») y el ritmo de
puntos es el de conducir normal; el récord solo sube. Si se quiere que
cueste: cortar la racha al saltar, una línea.

### 5.4 Selector de calidad con `?quality=` o `?canon` (declarado)

Marca el nivel guardado, no el que corre, y ofrece una recarga que no
cambia nada. Solo lo ve quien abre un enlace con esos parámetros (testers,
capturas); en una PWA instalada la URL no llega. Sin tocar en esta vuelta.

## 6. Comprobación final

### En el juego real

Un Chrome sin sonido, teclas y clics reales, foto del árbol tal como se
publica. Página oculta simulada (se redefine `document.hidden` y se
despacha `visibilitychange`); contexto perdido con `WEBGL_lose_context`.
Ningún error de consola en ninguna de las dos sesiones.

**Diálogos (13 casos, los 13 pasan):**

- Con Atmósfera abierta y el tren a 60 km/h, Space lleva la palanca a EB
  en el keydown, la hora no cambia (ni tras el keyup) y el tren frena;
  ↑ ↓ W S N mueven la palanca con el foco quieto en el panel; D abre
  puertas una vez (ni el doble toque ni la tecla mantenida las cierran).
  Tab recorre solo los 15 botones del panel, Enter sobre «Sunset» cambia
  la hora, Escape cierra y devuelve el foco al reloj.
- La valla sigue donde estaba: en la pantalla de inicio, en la Pausa, en
  «Acerca de» y en la hoja las teclas no conducen; Space sobre «Reanudar»
  reanuda.
- Atmósfera abierta + ocultar la página: al volver solo está la Pausa,
  con el foco en «Reanudar»; un Escape reanuda y el foco vuelve al reloj.
- Hoja abierta desde el HUD + ocultar: solo la Pausa; en 113 fotogramas
  seguidos el juego no corrió ni uno; un Escape reanuda.
- Hoja abierta desde la Pausa + ocultar: la hoja sigue arriba; Escape la
  cierra y queda la Pausa; otro Escape reanuda. Eligiendo estación,
  aterriza y no queda ningún diálogo.
- Contexto perdido con Atmósfera abierta: Pausa arriba con su aviso; al
  restaurar y reanudar, el juego sigue.
- En móvil vertical (390×844) el menú se ve entero y arriba.

**Juego (14 casos, los 14 pasan):**

- Sonda de sectores: cambiar estación del año, hora, clima, «automático»
  o cámara la cancela con el aviso nuevo, lo elegido queda aplicado y el
  juego no se pausa. Pausar la cancela con el texto de siempre. Dejada en
  paz termina sola a los 119 s en la Pausa con su log; con Atmósfera
  abierta sin tocar nada también termina sola, y deja la Pausa arriba y
  el panel cerrado.
- Racha: al saltarse una estación la llama desaparece con penalización
  −47 y con penalización 0 (la racha y el andén vacío se pusieron a mano
  por consola: la penalización 0 no sale sola en juego normal).
- Freno de emergencia: Enter con el foco en el botón lleva la palanca a
  EB; el ratón frena al apretar; y soltar el ratón después de haber
  movido la palanca a P1 la deja en P1.
- Tira de la línea: parado en Tokio se siguen viendo las notas de la
  vuelta; al salir queda limpia. Pasando Tokio de largo, se borran las
  demás y Tokio queda en rojo. Un salto con la hoja no borra nada.
- El cambio retirado no está: parado en Yokohama viniendo de Tokio las
  píldoras dicen «Tokyo / Yokohama», la cabina «次は NEXT YOKOHAMA», y al
  salir pasan a «Yokohama / Susukino».
- Una parada entera normal: la melodía arranca con las puertas abiertas;
  al cerrar deja de repetirse y la pasada en curso termina sola (leído
  del estado del motor de audio: el Chrome iba sin sonido).

**Sin comprobar**: Safari/WebKit e iOS en todo lo anterior (en particular
que cancelar el keyup evite el click de Space en un botón, y qué evento
manda VoiceOver al botón de emergencia); entrada táctil real (los toques
fueron eventos de ratón con emulación móvil); la cancelación por escena en
las dos sondas largas (solo se jugó con la de sectores, que no fija
escena); el texto nuevo de la sonda en japonés y español en pantalla.

**Vistos de paso, sin tocar** (ninguno es de este cambio): con la hoja de
estaciones abierta el foco nace en la primera fila (JL01 Tokio), así que
un Space la activa y salta a Tokio; la hoja abierta desde la tira o la
píldora (dos `div`) no devuelve el foco a quien la abrió; la sonda de
sectores termina con el tren rodando a la velocidad que llevara, en N; el
aviso de sonda cancelada sale centrado encima del panel de Atmósfera y
tapa la fila de estaciones del año y parte de la de clima hasta que se
cierra; y, jugando el cambio retirado, una parada tras saltar con la hoja
marcó «Late +20s» aunque el salto resincroniza el horario (sin
investigar).

### Revisión final del diff entero

«Publicable con cambios menores», todos aplicados: una frase de AGENTS.md
borrada sin querer (la que apunta a las decisiones pendientes de la vuelta
16), dos imprecisiones en las reglas nuevas de AGENTS.md, el aviso de
sonda cancelada en los tres idiomas (decía «el reloj y la cámara»; ahora
«el panel de Atmósfera y la cámara»), y dos comentarios de código. El
revisor recorrió las interacciones entre arreglos —tecla pulsada detrás
de Atmósfera cuando se oculta la página, fin de sonda con Atmósfera
abierta, orden dentro de `onMissed`— sin encontrar nada.

### Mutantes

Sobre los seis arreglos y el service worker, los revisores lanzaron 47
mutantes y murieron 44 (service worker 12 de 13, diálogos 11 de 12, juego
21 de 22); más diez míos sobre el árbol ya integrado, los diez muertos.
Sobreviven tres, aceptados: el manifest pedido antes que los bundles (el
orden no es una invariante); recorrer toda la pila en `removeDialog`
(equivalente); y el umbral de racha `≥ 2` en vez de `> 0` (el HUD pinta la
llama desde 2; la única diferencia en pantalla es un latido del marcador
tras una racha de exactamente 1, declarado en `skipScore.ts`).

### Ritual

Sobre el árbol final: `npm test` 1271 tests, 0 fallos, unos 30 s (eran 1239;
los 32 nuevos: service worker 3, pausa y diálogos 5 + 5, sonda 5, racha
4, emergencia 5, tira 5); `npx tsc --noEmit` limpio; `npm run build`
limpio.
