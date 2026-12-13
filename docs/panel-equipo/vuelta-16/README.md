# Vuelta 16 (2026-12-12): caza de fallos fuera de la calle

Rubén eligió «seguir solo con fallos» (sin gráficos, sin ciclo 0.3). Las
vueltas 13–15 habían mirado solo la vida de la calle; esta mira lo demás:
reglas de juego, HUD e idiomas, audio, cascarón y reloj/clima/andén.

**Resultado: diez fallos confirmados (nueve reproducidos con un test o un
modelo; el de la melodía, por lectura del código, porque `Game` necesita
WebGL). Seis arreglados y publicados; uno aplazado a su propia ronda; tres
son decisión de Rubén y no se han tocado.**

## 1. Cómo se buscó

Cinco buscadores, uno por zona, y cinco refutadores a la contra: un
hallazgo solo cuenta si el refutador lo confirma por su cuenta — con un
test propio sobre el código real siempre que se pudo; con una traza del
código cuando no (la melodía tras la pausa y el audio tras la sonda viven
en `Game`, que necesita WebGL) o con un test de modelo (la precarga del
service worker). Salieron doce, los doce confirmados; dos estaban repetidos
entre zonas (la melodía tras la pausa; la pausa bajo la hoja de
estaciones), así que son diez. Lo que devolvió cada agente está en
[CAZA.json](CAZA.json).

Después, un ingeniero por zona de ficheros con la regla de siempre —el
arreglo mínimo y un test que falla sin él—, cuatro revisores a la contra
(deshacen el arreglo en una copia y matan mutantes), sus cambios aplicados,
una comprobación en el juego real con un Chrome sin sonido y un último
revisor del diff entero. Informes en [ARREGLOS.json](ARREGLOS.json) y
[COMPROBACION.json](COMPROBACION.json).

Ritual antes de publicar: `npm test` (1239 tests, 33 s), `npx tsc --noEmit`
y `npm run build`, los tres limpios.

## 2. Los seis arreglados

| # | Qué veía el jugador | Causa | Arreglo | Test |
|---|---|---|---|---|
| 1 | Con lluvia o nieve, hacer exactamente lo que dice el HUD («desde la baliza de 250 m, por debajo de 65 / 55 km/h», y B5) **se pasaba Shirakawa-go** a ~40 km/h: estación saltada, penalización y racha perdida | `RAIL_ADVISORY_KMH` se calculó en llano; la pendiente se suma después del freno ya recortado por la adherencia y en esa bajada (−0,148) se come la mitad del freno mojado y dos tercios del nevado | El consejo es **por estación de destino**: `railAdvisoryKmh()` toma el publicado como techo y lo baja de 5 en 5 hasta que B5 desde la baliza no se pase ESA estación. Hoy solo baja Shirakawa-go: **45 / 35**. Las otras 29 siguen en 65 / 55. Lo contesta el integrador real (un `Train` desechable), no una fórmula aparte | `test/railAdvisory.test.ts` |
| 2 | Pausar (o bloquear el móvil) en los ~0,6 s siguientes a abrir puertas (el carillón y su margen) dejaba **toda esa parada sin melodía de estación** | El temporizador que la arranca tras el carillón descartaba la petición si el juego no corría o la página estaba oculta, y nadie volvía a pedirla | Se pide siempre que esas puertas sigan abiertas; el motor ya sabía aparcar un bucle pedido en pausa y soltarlo al reanudar (`pauseAudio.ts`) | `test/pauseAudio.test.ts` + los de pausa de `test/audioEngine.test.ts` |
| 3 | Con la hoja «Ir a una estación» abierta, si la página se ocultaba, **Escape reanudaba el tren detrás de la hoja** | El menú de pausa se abría debajo de la hoja, era el diálogo «más interno» y al cerrarse ponía la pausa a su propio estado | El juego queda retenido mientras el menú **o** la hoja estén abiertos (`pauseHold.ts`); un valor repetido no se vuelve a anunciar a `Game` | `test/pauseHold.test.ts` |
| 4 | En un móvil con, por ejemplo, catalán primero y español después, el juego salía en español y **los avisos de arranque y de error en inglés** | El cascarón miraba solo `navigator.language`; la interfaz recorre `navigator.languages` | `resolveBootLocale` recorre la lista con las mismas reglas que `resolveLocale`, y `deviceLanguages()` es quien la lee. Espejo, no import: el cascarón no puede depender de `src/i18n` | `test/boot.test.ts` (cruza las dos resoluciones sobre una tabla) |
| 5 | En iOS, tras una llamada con el juego a la vista, **las campanillas y clics de megafonía de todas las paradas hechas mientras tanto sonaban a la vez** | Con el reloj de audio `interrupted` cada anuncio programaba su entrada en el instante congelado | `playAnnouncement` —la única puerta por la que pasa todo anuncio, venga de `announce()` o de la cola— lo descarta con el reloj interrumpido. `suspended` en el primer arranque no cuenta: la fanfarria de bienvenida sigue sonando | dos en `test/audioEngine.test.ts` |
| 6 | (Solo testers.) Al terminar una sonda se abría Pausa pero **motor, rodadura y clima seguían sonando a nivel de marcha** detrás del menú | La sonda pausa desde dentro de `step()` y el resto de ese fotograma llamaba a `updateAmbient`, que toma cualquier fotograma como prueba de que el juego corre | El fotograma que encuentra el bucle parado no llama a `updateAmbient` | en `test/audioEngine.test.ts`, contra el motor real |

### Lo que los revisores cambiaron

- **Dos tests no protegían nada.** El de la sonda comprobaba una identidad
  (`f(false) === false`) y habría pasado sin la guarda de `Game`; ahora
  juega el par —pausa dentro del fotograma y resto del fotograma— contra
  el `AudioEngine` real. El del idioma probaba `resolveBootLocale` pero no
  quién le daba la lista: devolver `bootLocale()` a `navigator.language`
  traía el fallo entero de vuelta sin que nada fallara. De ahí
  `deviceLanguages()`.
- **Una guarda sobraba.** El arreglo del audio interrumpido tenía dos (en
  `announce` y en `playAnnouncement`); ningún test mataba la primera y la
  segunda cubre todos los caminos. Queda una, y un test nuevo para el
  anuncio que ya esperaba en la cola cuando entra la llamada.
- **El cableado no tenía test.** `Game` y `UI` no se construyen en node, y
  los tests fijaban la decisión pura pero no que el juego la usara:
  devolver `toggleMenu` a escribir el flag por su cuenta, o `!this.running`
  al temporizador de la melodía, dejaba todo en verde. Ahora cuatro tests
  leen el fuente (como ya hacían `cabSky`, `doubleFields` y
  `uiCabViewLayout`) y fijan que `UI.ts` solo escribe `paused` en
  `holdGame`, que el temporizador y `step()` pasan por `pauseAudio.ts`, que
  `Game` re-pide el consejo en sus cuatro momentos y que `bootLocale()` lee
  la lista. Y se fija de qué depende ese cableado: cuándo mueve `Train` su
  destino alrededor de cada evento (al saltarse una estación, después del
  aviso; al salir, antes).
- **La pista contradecía al chip.** El aviso de una sola vez
  (`hint.rail.wet` / `hint.rail.snow`) llevaba 65 / 55 escritos en los tres
  idiomas: la primera lluvia de un perfil camino de Shirakawa-go ponía
  «por debajo de 65» junto a un chip que decía 45 — el fallo otra vez. La
  frase lleva ahora `{kmh}` y `Game` le pasa la cifra del chip. La frase
  japonesa es la misma; solo el número deja de estar escrito.

Cada test nuevo se comprobó con su mutante en una copia del árbol: sin la
guarda, falla.

### Comprobado en el juego real

Dos pasadas jugando en un Chrome headless sin sonido contra el servidor de
desarrollo (clics y teclas reales por CDP; del juego se lee el estado y
solo se escribe lo declarado: la velocidad en la baliza, el tramo de la
sonda de mediodía, la visibilidad de la página y el estado `interrupted`
del audio), más una tercera, corta, tras el último retoque — esa sí llama
a métodos del juego para saltar y poner el clima. Todo pasa y no hay
un solo error de consola. Lo que se vio, en [COMPROBACION.json](COMPROBACION.json):

- **Consejo.** Chip 65 / 55 hacia una estación normal y 45 / 35 hacia
  Shirakawa-go, con lluvia, nieve y ventisca (la ventisca, solo en
  inglés); el 45 de Shirakawa-go, visto en los tres idiomas. A la
  cifra del chip en la baliza y B5 con teclas, el tren para en
  Shirakawa-go (mojado: −23,9 u, con una media zona de 26; nieve: −12,5 u).
  El control con la cifra vieja (nieve a 55) se la salta a 40 km/h. El chip
  cambia de 65 a 45 en el instante de salir de Kiyomizu y vuelve a 65 al
  salir de Shirakawa-go. La pista cita la misma cifra que el chip (cinco
  casos, tres idiomas).
- **Melodía.** Pausando a los 268 ms de abrir puertas y reanudando a los
  5 s: cero nodos de audio durante la pausa y la melodía arranca en el
  mismo clic de «Reanudar». Igual ocultando la página. Saltando a otra
  estación desde la pausa no suena la de la estación que se dejó. Al
  cerrar puertas se corta como siempre.
- **Hoja y pausa.** Los seis caminos; en el del fallo el tren no se mueve
  mientras la hoja sigue en pantalla, y en ninguno queda el juego
  corriendo tras un diálogo ni pausado sin uno.
- **Sonda.** La de sectores dejada terminar sola (2,5 min) y la de mediodía
  adelantada a su último tramo: a los 2 s del menú, motor y rodadura a 0 y
  la lluvia en su nivel de pausa exacto; al reanudar, todo vuelve.
- **Idioma del cascarón.** Con «ca-ES, es-ES» el aviso de contexto perdido
  sale en español; con «fr-FR, ja-JP», en japonés; con «fr-FR, en-GB,
  ja-JP», en inglés — igual que la interfaz en los tres.
- **Audio interrumpido.** Forzando el estado sobre el contexto (no se puede
  provocar en escritorio): cuatro anuncios pedidos, cero nodos arrancados,
  cola vacía; al quitarlo, el siguiente suena normal. **Sin probar en un
  iPhone.**

Vistos de paso por quienes jugaron, sin tocar (no son de este cambio):
parado en una estación el HUD rotula «PARADA ACTUAL» con la estación
ANTERIOR hasta que se sale; y el aviso de retraso («Late +21s») usa la
clase de estilo del rebase de parada.

### Lo que queda declarado

- **Consejo de carril.** En las tres estaciones en subida (Uji, Kiyomizu,
  Otaru), B5 desde la baliza a 65 con carril mojado deja el tren parado
  antes de la zona: unas 8, 26 y 5 u antes de su borde (34, 52 y 31 u antes
  de la marca; medido por un verificador con el integrador real). Ya
  pasaba, y el consejo es un techo. En Shirakawa-go mojado el
  margen por el lado corto es de unas 2 u (para a −23,9 de una media zona
  de 26): quien frene un poco antes de la baliza se queda corto y tiene
  que arrimar el tren, sin penalización.
- **Audio interrumpido.** Los anuncios que caen durante la llamada se
  descartan, no se aplazan: esas paradas no tienen anuncio al volver. Un
  iOS que informe de la interrupción como `suspended` después de haber
  sonado sigue apilando (distinguirlo del arranque lento arriesga la
  fanfarria de bienvenida). Sin comprobar en un iPhone.
- **Hoja y pausa.** El orden visual sigue mal: al volver con la hoja
  abierta, Pausa queda dibujada debajo y el primer Escape cierra un menú
  que no se ve. El tren ya no arranca. Arreglarlo es decidir si
  `openPauseMenu` cierra la hoja o se dibuja encima.
- **Sonda.** En ese mismo fotograma `applyPrecipitation` aún puede escribir
  lluvia y viento a nivel de marcha si el nivel cambió más de 0,03 (hace
  falta una boca de túnel justo ahí).
- **Contexto WebGL perdido + «reanudar» con las puertas abiertas**: la
  melodía aparcada suena con el juego congelado hasta que vuelve el
  contexto. Ya pasaba si la melodía estaba sonando al perderse.

## 3. Aplazado: el service worker

Al instalar, el worker precarga los ficheros de nombre fijo (`.m4a`,
privacidad, manifest) a través de la caché HTTP: en los ~10 minutos
siguientes a un despliegue una generación nueva puede guardar bytes viejos
de un `.m4a`. El arreglo es `cache: 'reload'` en esas peticiones. No va en
esta publicación: tocar el worker exige la prueba de navegación de cinco
casos (AGENTS.md) y el alcance es mínimo. Su ronda es la siguiente.

## 4. Decisión de Rubén (sin tocar)

### 4.1 El tren va siempre lleno

`PEAK_ARRIVALS = 0.42` se ajustó contando «unos 45 s entre paradas», pero
cada andén acumula gente durante una **vuelta** entera entre dos visitas
(1627 s por horario, 36 veces más). Con un conductor perfecto, desde la
segunda vuelta el tren va 320/320 en todas las paradas, 26 de 30 andenes
acaban en el tope de 420 y, de madrugada, un andén tranquilo tiene de
media 380 personas esperando. El comentario del propio
código pide otra cosa: que el tren se llene en hora punta y solo quede
gente en tierra en los grandes nudos.

`node --experimental-strip-types scripts/measure/passengerFlow.ts`
(seis vueltas, la primera sin contar):

| Ritmo | Paradas con el tren lleno | A bordo tras parar (p10 / mediana / p90) | Suben por parada | Paradas con gente en tierra (media) | Andenes en el tope | Figuras en cola, de 18: tranquilo / medio / urbano / gran nudo | Esperando de madrugada en un andén tranquilo |
|---|---|---|---|---|---|---|---|
| 0,42 (publicado) | 100 % | 320 / 320 / 320 | 58 | 100 % (338) | 26/30 | 18,0 / 18,0 / 18,0 / 18,0 | 380 |
| 0,2 | 100 % | 320 / 320 / 320 | 58 | 100 % (254) | 10/30 | 16,3 / 18,0 / 18,0 / 18,0 | 270 |
| 0,1 | 99 % | 320 / 320 / 320 | 58 | 99 % (117) | 3/30 | 7,9 / 16,3 / 17,1 / 18,0 | 104 |
| **0,06** | 29 % | 257 / 300 / 320 | 55 | 29 % (16) | 0/30 | 3,3 / 7,0 / 11,9 / 17,8 | 34 |
| 0,04 | 0 % | 172 / 210 / 253 | 39 | 0 % (0) | 0/30 | 2,2 / 4,6 / 5,1 / 12,3 | 22 |
| 0,03 | 0 % | 125 / 155 / 188 | 29 | 0 % (0) | 0/30 | 1,7 / 3,6 / 4,0 / 9,2 | 17 |
| 0,02 | 0 % | 80 / 100 / 121 | 20 | 0 % (0) | 0/30 | 1,1 / 2,4 / 2,9 / 6,0 | 11 |
| 0,012 | 0 % | 39 / 54 / 74 | 12 | 0 % (0) | 0/30 | 1,0 / 1,3 / 2,0 / 3,8 | 7 |

0,06 es el que más se parece a lo que el comentario dice querer. Es el
mejor caso (un conductor más lento satura antes) y una sola semilla del
reparto inicial. No se cambia sin Rubén: cambia cuánta gente se ve en cada
andén, cuánto se llena el tren y lo que cuesta saltarse una parada.

### 4.2 Con el tren lleno sube toda la cola

`Passengers.releaseQueue` manda a la puerta a todas las figuras que
esperan, suba quien suba según el contador: con el tren lleno toda la cola
camina a la puerta y el andén se queda vacío en pantalla, aunque solo
suben los que caben tras bajar (58 por parada de media según la medida; en
el caso extremo, nadie) y el contador deja cientos esperando. Hoy pasa en
casi todas las paradas (por 4.1); con 0,06 pasaría solo en los nudos. El arreglo (`releaseQueue(riders)`) cambia la coreografía de
embarque publicada (Personajes, regla 4) y varios tests: mirada a ciegas
antes de entrar.

### 4.3 La sonda gráfica no cierra el cielo

La «Prueba gráfica» (invierno, ventisca, 22:00) para el reloj, y con el
reloj parado la nubosidad no avanza hacia su objetivo: se mide con el
cielo que hubiera al pulsar. El arreglo es una línea
(`overcast = overcastGoal` al arrancar, como ya hace la de mediodía), pero
una sonda nueva dejaría de ser comparable con la certificada de 0.2.3, y
no se sabe con qué cielo se midió aquella.

Este texto pasó por dos lectores de solo lectura contra sus fuentes antes
del commit; lo que corrigieron está ya dentro.

## 5. Qué hay en esta carpeta

- `CAZA.json` — hallazgos y veredictos de los diez agentes de la caza.
- `ARREGLOS.json` — informes de los cinco ingenieros y los cuatro revisores.
- `COMPROBACION.json` — la comprobación en el juego real y el último
  revisor del diff.
