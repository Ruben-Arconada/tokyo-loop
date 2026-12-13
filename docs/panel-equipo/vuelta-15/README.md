# Vuelta 15 (2026-12-12): el caminante atascado al final del camino 1018

**Resultado: tres intentos, ninguno integrado. Producción sigue en
`f724d6c`.** Las tres ramas quedan archivadas; no se resucitan tal cual.

El defecto sigue en lo publicado y está descrito abajo. Lo que esta vuelta
deja claro es por qué no entra la regla que se probó: en las medidas
quitaba el atasco, y mirada en pantalla, a ciegas, se prefirió lo
publicado.

Este texto pasó por tres lectores de solo lectura contra las fuentes antes
del commit; lo que corrigieron está ya dentro.

## 1. El defecto, y dónde está

Un adulto que anda solo llega al final de su camino con una fila de
colegiales viniendo de frente. La fila giró hace menos de
`SCHOOL.turnAgain` (32 s), así que no vuelve a girar: se queda delante
(`restAtEnd`). La rama «still» de `noRoom` gira al caminante hacia su final
y el final lo devuelve. A la vista es un adulto girándose sobre un punto, a
menudo encima de un plantado del plan. En las réplicas medidas dura entre
3,6 y 16,6 s seguidos (el comentario del código dice «6–15 s»). `noRoom`
solo se llama con la vida encendida: con `?npclife=off` no ocurre.

**El camino 1018 está entre Kanazawa y Takayama**, no en el andén de
Takayama. Su extremo (x 1604,7; z −705,7 en el plan real) queda a 75 u de
la cabina parada en Kanazawa, a unas 102 u del centro de Kanazawa y a unas
129 u del de Takayama (calculado con `Track` por uno de los verificadores;
los «124 u del centro de la estación» del informe §10.7 son de Takayama).
Las réplicas de node que lo llamaban «Takayama 13:00 a 20/40 km/h» pasan
por él camino de Takayama. En el juego se ve desde la cabina **llegando a
Kanazawa**, a 60–75 u, y al salir de ella.

## 2. Los tres intentos

| Rama | Punta | Qué hacía | Por qué no entra |
|---|---|---|---|
| `rc/npc-v15-extremo` | `59b8dd8` | Giro forzado de la fila ante un caminante encerrado (`087dafb`, `b0b03e1`), un test (`786ae92`), un retoque de `comingThrough` (`a7bb867`) y el paso del niño que espera (`59b8dd8`) | El último escéptico, con semillas nuevas: paradas vistas en Kōyasan a 0,976 de las publicadas (mínimo 0,98) y episodios nuevos de sobra, entre ellos un vaivén de 5,8 s en Kamakura. Los dos fallos aparecen con `a7bb867` y no sin él |
| `rc/npc-v15b` (C1) | `1f57099` | Lo mismo sin `a7bb867` ni `59b8dd8`: `f724d6c` + `087dafb` + `b0b03e1` + `1f57099` | Cumplió su regla en tasas (§3) y **falló la segunda mirada a ciegas** (§5) |
| `rc/npc-v15c` (C1b) | `a8f3952` | C1 + una condición en `turnFile` (`e2b0fd9`): pasados los primeros 4 s del bloqueo de 32 s y salvo los 4 últimos, el bloqueo solo impide otro giro ante un adulto no encerrado. Más tres tests | Falló su regla (§4) |

Los parches están en esta carpeta: `giro-forzado-ARCHIVADO.diff`
(`f724d6c..1f57099`) y `condicion-del-bloqueo-DESCARTADA.diff`
(`1f57099..a8f3952`).

El paso del niño que espera (`rc/npc-v15b-kid`, `e2fffae`) no se juzgó en
esta vuelta.

## 3. C1 contra su regla (fijada en tasas antes de medir)

Réplicas en node con el plan real, sin navegador; BASE = `f724d6c`.
Semillas nunca usadas antes. Cifras completas en `MEDIDAS.json`.

- **El caso del 1018 a 40 km/h** (par caminante–plantado a < 0,4 u más de
  2 s seguidos, 300 semillas por juego): 8 y 1 casos → **0 y 0**. Con los
  juegos 16101 y 17101, 3 y 2 → 0 y 0.
- **Episodios de atasco o de final a la vista**, barrido de 12 estaciones ×
  4 horas × 3 velocidades × 60 semillas (8.640 casos por árbol y juego),
  cuatro juegos juntos: ≥ 2 s seguidos **234 → 78** (33 %); > 5 s seguidos
  **42 → 6** (14 %); 1 episodio nuevo (3,0 s, Kawasaki) por 100 perdidos.
  Juego a juego, el de > 5 s no cumple el 50 % en 17101 (3 → 2): los dos
  que quedan ya estaban en lo publicado (Ginza 1967 y Shinsekai 944).
- **Pares de adultos ≥ 5 s acumulados**: no suben en ninguna de las diez
  configuraciones de la regla; paradas a la vista ≥ 0,996 de las
  publicadas. Fuera de esas diez, en Nagoya con el juego 701–712 suben de
  5 a 9 (seis nuevos, todos en el camino 1086) y con seis juegos más bajan
  de 26 a 19.
- **Contratos**: 288 de 288 trazas idénticas con la vida apagada y con solo
  niños, plan real y abierto; `tsc` limpio; batería entera en verde.

**Lo que C1 traía de nuevo** (declarado antes de mirar):

- El giro forzado deja `kidTurnT = SCHOOL.turnAgain`. Durante esos 32 s
  `turnFile` vuelve en su primera línea: la fila no puede girar **ni
  reposar** ante nadie y se queda parada en fila; los caminantes que la
  encuentran se paran uno encima de otro (Nagoya 13:00 a 40 km/h, camino
  1086: 10,0 s seguidos; semilla 14377, detrás de la fila parada ante un
  plantado: 4,0 s; semilla 15133, delante de ella en el extremo: 2,2 s).
- Filas con un regiro rápido a la vista (< 5 s tras el anterior): **11 →
  76** en los cuatro juegos. Giros de fila vistos: entre +2,9 % y +3,8 %
  según el juego.
- Muestras adulto–niño por debajo de `kidRoom`: −2,9 % y −11,9 % con los
  juegos 601 y 701; +3,1 % y +4,8 % con 1001 y 1101.

## 4. C1b: por qué se descartó

Decisión escrita antes de medir: «si C1b falla alguno de T1–T8, se
descarta y el candidato vuelve a ser C1; no habrá más vueltas de código en
ningún caso».

Falló T2 con el juego 17101–17160: episodios > 5 s seguidos a la vista
**3 → 6**, y ≥ 2 s en el 50,9 % de BASE (tope 50 %). Los nuevos de más de
5 s son tres casos en el camino 264 de Susukino: un adulto quieto
10,4–13,6 s en su final, junto a una fila en reposo (el informe de medida
dice en un sitio «tres» y en otro «cuatro de los seis»). No están ni en lo
publicado ni en C1.

Aparte, el agente de tests encontró otro fallo de la condición, en un
camino corto sintético: `adultWaits` llama a `turnFile(i, f)` con
`boxed = false`, así que con la condición nueva la fila reposa ante un
**segundo** caminante encerrado y ese vuelve a girarse sobre un punto (en
las ocho semillas probadas: de 4 a 324 giros en 60 s). Es lo que C1
cerraba. Nadie trazó si los episodios de Susukino vienen de ahí.

## 5. Las dos miradas a ciegas sobre C1

Seis jueces sin contexto de qué lado es cuál, material sin metadatos ni
texto que lo delate, los mismos dados en los dos árboles (gente idéntica
fotograma a fotograma hasta que la regla actúa).

### 5.1 La primera no tenía potencia (`CIEGAS-1.json`)

Catorce escenas: doce con semillas sin elegir y dos buscadas. La regla
actuaba en **una** (Kanazawa 13:00, semilla 307: 4 votos por el candidato,
1 por lo publicado, 1 «igual»). Doce eran idénticas (72 de 72 «igual»).
Las dos buscadas se eligieron con un criterio de defecto —un adulto que
anda a < 0,4 u de otra persona más de 4 s seguidos, a la vista— que
encontró otra cosa: salieron de Susukino 16:00 y eran idénticas en los dos
árboles. Formalmente «pasaba»; con una escena no decide nada.

### 5.2 Buscar las escenas por el hecho

Un árbol instrumentado (`__forced`; después también `__blocked`) y 220
cargas del juego en un Chrome sin pantalla, de 60 s cada una, en doce
configuraciones de seis estaciones: hubo giro forzado en 8 cargas según la
tabla del explorador (su texto dice 10) y **a la vista solo en 3, todas
«Kanazawa 13:00 llegando»** (semillas 503, 517 y 530, de 30). En Takayama
13:00 (70 cargas según la tabla, 90 según su texto: llegando, parado y de
paso a 20 y 40 km/h), Susukino 16:00, Fukuoka 8:00 y Nara 8:00, ninguna; en
Nagoya, 5 de 70, todas en el camino 656 y tapadas por casas. Para la
segunda mirada se probaron 17 semillas más de Kanazawa (531–547) con 90 s:
siete con giro forzado, todas a la vista (el informe dice «6» y enumera
seis; la 547 aparece después con giro a los 19,5 s).

En el juego, pues, el giro forzado se vio en una fracción de las llegadas
a Kanazawa a las 13:00 —3 de 30 en una tanda, 7 de 17 en la otra, que
duraba más— y en ninguna de las otras once configuraciones exploradas. En
los barridos de node la regla actúa en más sitios (por eso bajan los
episodios en doce estaciones). Otras horas de Kanazawa no se exploraron.

### 5.3 La segunda: no pasa (`CIEGAS-2.json`)

Ocho escenas donde la regla actúa (semillas 503, 517, 530, 533, 535, 538,
546 y 547; 90 s; giro entre los 17 y los 58 s) y tres controles sin giro
(501, 502 y 504).

Regla fijada antes de mirar: R0 al menos cinco escenas que difieren; R1 los
votos por el candidato no son menos que por lo publicado; R2 tampoco las
escenas ganadas; R3 ningún juez prefiere lo publicado por tres escenas
netas o más; R4 encimados + clavados en el candidato no son más; R5 filas
raras ≤ las publicadas + 3.

| | Candidato | Publicado | «Igual» |
|---|---|---|---|
| Votos (8 escenas × 6 jueces) | 8 | **28** | 12 |
| Escenas ganadas | 2 (517; 538 sin mayoría) | **5** (503, 530, 533, 546, 547) | 1 empate (535) |
| Encimados contados | 81 | 54 | |
| Clavados contados | 32 | 27 | |
| Filas raras contadas | 45 | 21 | |
| Controles (3 escenas) | 0 | 0 | 18 de 18 |

Preferencia neta por lo publicado, juez a juez: vida 4, defectos 3,
colegiales 5, calle japonesa 4, teléfono 1, sin contexto 3. **Fallan R1 a
R5; solo se cumple R0.**

**Lo que vieron.** En las cinco escenas que ganó lo publicado, la razón
que más se repite es que en el candidato la fila, tras girar, echa a andar
hacia los adultos que venían detrás y acaba metida entre ellos, mientras
en lo publicado espera junto al poste y los adultos pasan más separados
(así lo resumen «colegiales» y «vida»). En sus notas generales, otros tres
jueces («defectos», «calle japonesa», «sin contexto») dicen que el defecto
—la fila hecha una piña con adultos encima, o tiesa mucho rato— sale en los
dos lados y cambia de escena a escena. El juez de teléfono, que a ese
tamaño vio una sola escena entera, dice que así «casi no hay diferencia» y
que sus tres preferencias solo se ven ampliando.

**Lo que el candidato no quitaba, y lo que lo publicado enseña.** En lo
publicado, cuatro de los seis jueces anotaron al caminante que «va y
viene» en seis de las ocho escenas: el defecto se ve. En la 517, la única
que el candidato ganó por mayoría (4–1–1), se prefirió la fila andando a la
fila parada con ese caminante delante. Y en la 547 cinco jueces describen,
en el candidato, a una pareja girándose en el sitio una encima de otra.

**El bloqueo de 32 s no explica la derrota.** Llamadas devueltas por el
bloqueo solo hubo en una de las ocho escenas (semilla 530: 902 llamadas,
s 70,5–85,5, la fila parada encima de una adulta). De las otras siete, el
candidato perdió cuatro y empató una. En cuatro de esas cinco los jueces
describen también una fila tiesa 17–20 s junto a caminantes, sin ninguna
llamada bloqueada contada: de dónde sale esa fila clavada no se averiguó.

Dos pares de hojas en esta carpeta, las mismas que vieron los jueces:

- `ciegas2-kanazawa-1300-semilla503-zoom-44-54s-*.png` — sin bloqueo: en el
  candidato la fila con su maestro se va a la izquierda sobre los dos
  adultos de blanco; en lo publicado se queda junto al poste.
- `ciegas2-kanazawa-1300-semilla530-zoom-71-80s-*.png` — con bloqueo: la
  fila parada sobre la adulta de granate. La hoja enseña 10 s; el bloqueo
  dura 15 s (70,5–85,5) y los jueces lo vieron entre 15 y 20 s. En la de lo
  publicado se ve al caminante yendo y viniendo.

### 5.4 Lo mismo medido en el mundo (`MUNDO.json`)

Con los volcados de posiciones de esas ocho escenas (una muestra cada
0,5 s, desde el giro, gente a menos de 35 u del extremo del camino; los
volcados no se guardan en el repo, el recuento sí):

| Segundos de par, ocho escenas | Publicado | Candidato |
|---|---|---|
| Dos adultos a < 0,4 u | 57,5 | 35,5 |
| Adulto y niño a < 0,95 u (`kidRoom`) | 119,0 | 87,5 |
| Adulto y niño a < 0,6 u | 0 | 0 |
| Adulto y niño a < 1,5 u | 864,0 | 924,5 |

Por distancia, el candidato tiene **menos** gente encimada, y eso aguanta
al cambiar la definición: dos adultos a < 0,4 u baja en 5 escenas, iguala
en 3 y no sube en ninguna; con radio de 20 u, 44,5 → 21; con 50 u,
83 → 65; contando desde t = 0, 73 → 51. Lo que sube es el tiempo de
adultos a menos de 1,5 u de un niño: +7 % con 35 u (en las ocho escenas),
+1,7 % con 20 u (en cinco de ocho). Es una señal pequeña y ninguna regla de
adopción la miraba. Los jueces, en pantalla, contaron más encimados en el
candidato (81 contra 54). Las dos cosas son ciertas; la que decide si se
publica es la mirada (regla 13 de AGENTS).

## 6. Decisión

C1 no va al panel de siete y no se publica. No hay más vueltas de código
sobre esta regla: estaba escrito antes de medir C1b.

El defecto queda declarado en lo publicado. Para quien vuelva:

- **Lo que se juzgó peor es esta forma de hacer girar a la fila** (C1). No
  está probado que cualquier giro sea peor: en la 517 se prefirió la fila
  andando.
- **Hipótesis sin probar:** tocar al caminante (que se quede quieto,
  mirando, en vez de girarse) y dejar a la fila esperando. Ningún árbol que
  haga eso se ha juzgado.
- Se juzga **primero a ciegas, con escenas buscadas por el hecho**, y solo
  después se gastan rondas de medida. Aquí se hizo al revés: dos rondas de
  medida dijeron «mejor» antes de que nadie mirase ocho escenas reales.
- En las configuraciones exploradas en el juego solo apareció a la vista
  llegando a Kanazawa a las 13:00, a 60–75 u. Dónde más se ve el defecto en
  lo publicado no se ha buscado en el juego. No es urgente.

## 7. Lecciones

1. **Las métricas de encimado no ven una fila andando entre adultos.** Los
   detectores de pares (a < 0,4 u y bajo `kidRoom` en las escenas) y los de
   atasco bajaron. Los que subieron —adulto y niño a < 1,5 u, +2 a +7 %
   según el radio; regiros rápidos, 11 → 76; `kidRoom` en dos de los cuatro
   barridos, +3 a +5 %— eran pequeños o no formaban parte de la regla de
   adopción. Ninguno pesaba «la clase se mete entre la gente» como defecto,
   y la escena se veía peor.
2. **Un cambio que actúa en pocas llegadas necesita escenas buscadas por el
   hecho** (instrumentar el candidato y quedarse con las semillas donde la
   regla actúa a la vista), no por un criterio de defecto ni al azar.
3. **Una regla de adopción «ningún episodio nuevo» es incumplible** cuando
   lo publicado ya produce decenas de episodios por barrido que cambian con
   la semilla. Se escribe en tasas.
4. **Un Chrome de captura a la vez**, y esperar a que muera el anterior:
   una captura que arranca justo detrás de otra sale con ruido de píxeles
   con la gente idéntica (65–118 px y hasta 40 niveles en la segunda
   mirada; 56–433 px en la primera). La «diferencia fija» de Dōtonbori
   21:00 de la primera mirada no era de los árboles: búferes instanciados y
   estado de la calle idénticos, y con un solo Chrome los fotogramas salen
   iguales byte a byte. Que la causa fueran los dos Chrome en paralelo de
   aquella captura quedó como hipótesis.
5. **El nombre de una réplica no es un sitio del juego.** «Takayama 13:00 a
   40 km/h» era un tramo entre dos estaciones que el jugador ve, sobre
   todo, desde Kanazawa.

## 8. Qué hay en esta carpeta

- `MEDIDAS.json` — lo que devolvió cada agente de medida: el último
  escéptico de la primera rama, C1, los dos puntos abiertos, C1b, el
  explorador de escenas y C1 con los juegos 16101 y 17101. Rutas
  abreviadas. Donde el texto de un agente y su tabla no coinciden, este
  README sigue la tabla y lo dice.
- `CIEGAS-1.json`, `CIEGAS-2.json` — regla, clave, votos y recuentos por
  escena y juez, y el informe de quien preparó el material.
- `MUNDO.json` — el recuento de §5.4, escena a escena, con sus variantes.
- Los dos parches y las cuatro hojas de comparación.
