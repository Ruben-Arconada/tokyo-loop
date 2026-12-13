# Informe de integración — personajes 2D: todos sprites, vivos, y los colegiales

Fecha: 2026-12-11. Rama `rc-0.2.4`. Lo escribe quien integra, para el panel:
qué pidió Rubén, qué ha entrado, qué mide el árbol que se publica contra lo
publicado (`3e39ec6`), qué queda declarado y qué tiene que decidir él.

**El código que se juzga es `61b47a6`.** Los commits posteriores de la rama
solo añaden este informe, las cifras, las hojas, el acta del panel, la
documentación (`AGENTS.md` y `SISTEMAS-0.2.4.md` §23) y un cambio en
`vite.config.ts` (la etiqueta de commit se le pregunta al propio árbol,
§4.9: dos líneas de código y su comentario): `git diff 61b47a6 HEAD -- src
test` está vacío. **El panel lo aceptó con 7 de 7 notas de 8 y ningún
bloqueo (§9).** Lo
publicado es `3e39ec6` (= `5d231f7` + los jingles) y es antepasado de la
rama: publicar es un fast-forward.

Esta entrega **no es gráfica**. No toca el objetivo «×4», que sigue sin
declararse (la tanda 5 quedó en ×2,2 en la vista clásica y ×3,0 en la amplia
a ciegas: `aceptacion-tanda5.md`). La versión sigue en `0.2.4`: la decide
Rubén.

Este informe y la documentación que lo acompaña (§23, `AGENTS.md`, el
`LEEME.md` de las hojas) pasaron, antes de llegar al panel, por cuatro
verificadores que contrastaron cada cifra con su fuente (406 afirmaciones).
Encontraron 32 discrepancias y 27 omisiones: tres marcadas como falsas —dos
afirmaciones del andén que su propio verificador ya había corregido (D13) y
una unidad equivocada en §23— y el resto atribuciones imprecisas y erratas;
ninguna cifra de las tablas de la calle, los colegiales, la vida o el coste
estaba mal. Está todo corregido aquí; la lista completa, en
`docs/rc/rc-0.2.4/personajes-2d-final-integrador.json`.

## 0. En una página

- **Qué gana Rubén.** Ya no hay figuras 3D: todo personaje es un sprite de la
  misma hoja. La gente se mueve —en el andén, y en la calle con el ritmo de
  su distrito—, casi todas las zonas tranquilas dejan de estar vacías
  (Kiyomizu y Shirakawa-go siguen sin nadie en la calle) y hay colegiales de
  gorra amarilla y ランドセル a sus horas. Y en la calle hay **menos** gente
  dibujada encima de gente que en lo publicado (§4.5).
- **Qué NO se ha conseguido.** La diferencia ciudad/rural es clara en cifras y
  se nota poco a simple vista a escala de pantalla. En la calle de Nara quedan
  caminantes que van y vienen en un tramo corto y, a ratos, dos adultos
  superpuestos. La calle cuesta más CPU que la publicada (microsegundos por
  frame, sin efecto medible en GPU) y el mundo tarda unos 120 ms más en
  construirse (116–122 según la tanda). Nada se ha medido en un iPhone.
- **Qué tiene que hacer él.** Jugarlo en su móvil. Decidir si el rodeo
  (`?walkaround=on`) se enciende, si la hilera de gente junto a la vía en las
  zonas tranquilas es lo que quería, y si Nara se arregla ahora o en el
  siguiente ciclo (§7).

## 1. Qué pidió Rubén y dónde está la prueba

Su mensaje (2026-12-01): «por ahora gráficos queda bien, hay que dejar ya
todos los npc y personajes en 2D no con los 3D que metimos de prueba porque
aparecen ambos, se deben mover un poco más están estáticos y lo quiero como
bullicioso en ciudad y algo más sosegado en rurales etc... faltan los niños
estos de las mochilas y gorritos amarilos típicos colegiales por cierto».

Las pruebas son de la medida final sobre `61b47a6`, salvo donde se dice otra
cosa.

| Lo que pidió | Qué hay | La prueba | Fusible |
|---|---|---|---|
| Todo en 2D, sin las figuras 3D de prueba | Las figuras híbridas de 0.2.1 no se construyen. Cola, empleado, calle y niños salen en un solo draw instanciado (más el de sombras) | **0** mallas 3D de persona recorriendo el grafo, por defecto: en 4 de 4 arranques reales, en el viaje, en producción, y también con `npclife=off`, `kids=off` y `walkaround=on`. Lo publicado tiene 6 (`hybrid-passengers-021`), las mismas que devuelve `?npc3d=on`. Sobre `eb38a2b`: 12 poses con 6 draws menos (§4.2) | `?npc3d=on` las devuelve para un A/B |
| Que se muevan más | La cola mira, se gira, da medio paso, un paso o un paseo encima del balanceo; la calle anda, se para, se cruza y se cede el paso | Fracción de gente en encuadre que se mueve de un segundo al siguiente, arranque real, n = 4: cabina **0,557–0,584** frente a 0,441–0,548; andén **0,578–0,607** frente a 0,301–0,398; exterior **0,496–0,534** frente a 0,300–0,381. Caminantes quietos más de 20 s en la calle: **0** frente a 23 en la medida de la calle (30 casos) y 0 frente a 39 en la de la partida (§4.5) | `?npclife=off` |
| Bullicioso en ciudad, sosegado en lo rural | La densidad y el paso de la calle los da el distrito de la zona (`STREET_BUSTLE`); lo rural tiene poca gente, despacio, y casi nadie de noche | Cabina, 8:00 y 13:00 juntas (n = 2): ciudad 15–34 vistos y **19,1–36,7** movimientos/s; rural 5–15 y **2,9–10,9**. Lo publicado: ciudad 11–27 y 6,6–13,9/s; rural 0, calle vacía (§4.3). **Se consigue solo en parte: a simple vista se nota poco** (§6, D12) | `?npclife=off` |
| Los colegiales de gorra amarilla y mochila | Dos filas nuevas de la hoja (niño y niña). Salen 6:45–9:15 y 14:00–17:15; entre medias, una excursión con dos maestros en parte de las zonas; ninguno de noche | De 3 a 9 alumnos vivos a las 7:30, 8:30, 15:00 y 16:30 en Tokio, Nagoya, Takayama, Nara e Hiroshima (en Kamakura, 3 o ninguno según la carga); **0** a las 6:00, 18:00, 20:00 y 22:00 en las 6 zonas medidas; en el arranque real se ven 3–6 en la acera de Tokio desde el primer minuto (§4.4) | `?kids=off` |

## 2. Qué hay integrado

Dieciséis commits sobre lo publicado (`git log 3e39ec6..61b47a6`): 30
ficheros, +16.265/−547 líneas; de ellos 11 de `src/` (+6.915/−530), casi todo
en `streetLife.ts` y `Passengers.ts`.

| Commit | Fecha | Qué es |
|---|---|---|
| `a0c4950` | 12-01 | Los tres fusibles de lo que pidió Rubén: figuras 3D apagadas, gente viva, colegiales |
| `ea8f055` | 12-01 | Todo personaje es un sprite, y vivo: las colas se mueven y pasean, la calle lleva el paso de su distrito, los colegiales van a la escuela |
| `6d26920` | 12-01 | Lo rural es sosegado, no vacío: un camino pegado a la valla del corredor, poca gente, despacio, y una fila de colegiales a las ocho |
| `cca1b16` | 12-03 | La calle cumple: los colegiales andan donde la cabina los ve y se van enteros y fuera de vista; ninguna calle de ciudad más vacía que la publicada |
| `933466e` | 12-03 | Las colas vuelven a balancearse y viven encima, solo donde el ojo las ve; dos personas de un andén ya no se atraviesan |
| `9330ae8` | 12-03 | Lo que la verificación encontró fuera del juego: un test que fallaba una de cada sesenta veces, una captura que sonaba y una semilla que no cargaba en dev |
| `ef4ec89` | 12-04 | Los colegiales del arranque están vivos y salen en fila |
| `75229f8` | 12-10 | Documentación de los personajes hasta ahí |
| `be1e7d3` | 12-10 | Fusión de los jingles, que ya estaban en producción (`main` = `3e39ec6`) |
| `2f8f337` | 12-10 | El velo por plaza: los colegiales se quedan en el tramo de su camino que la cabina ve entero; un niño cede a un adulto y un adulto a un grupo que espera |
| `eb38a2b` | 12-10 | Los pasos de la cola rodean lo que los pases de arte plantan en el andén; el rodeo de quien sube y baja queda construido y **apagado** |
| `368f624` | 12-10 | Un colegial del andén no cambia de ropa mientras la cabina lo ve: la guarda pasa a 220 u |
| `2413d75` | 12-10 | Cierre de la calle: cada guarda con su test, la batería de la calle en 50 s, plan y `update()` más baratos con los mismos números |
| `917c411` | 12-10 | Vuelta 6: nadie se dibuja encima de nadie en la calle; un niño del andén conserva su ropa de noche con el tren en marcha |
| `852f05e` | 12-10 | El plan y la rejilla de la calle se construyen un quinto más baratos con las mismas respuestas |
| `61b47a6` | 12-10 | Remate: dos retenidos por una misma fila ya no comparten punto, el adulto apartado espera de pie con balanceo, el plan suelta la rejilla |

Reglas y sistema: `AGENTS.md`, sección «Personajes» (diecisiete puntos), y
`SISTEMAS-0.2.4.md` §23.

## 3. Fusibles y con qué valores se propone publicar

| Fusible | Se publica | Qué hace | Por qué esa posición |
|---|---|---|---|
| `npc3d` | **apagado** (`?npc3d=on`) | Devuelve las figuras 3D de 0.2.1 en Susukino y Nishiki | Es lo que pidió Rubén. Apagado no se construyen: 0 mallas |
| `npclife` | **encendido** (`?npclife=off`) | Vida del andén y de la calle | Es lo que pidió. Apagado **junto con `kids`**, la calle es la publicada al número (`test/fixtures/streetLife-5d231f7.ts`) y su construcción vuelve a 104,3 ms |
| `kids` | **encendido** (`?kids=off`) | Colegiales en andén y calle | Es lo que pidió. Apagado: 0 niños en todos los censos |
| `walkaround` | **apagado** (`?walkaround=on`) | Quien sube y baja rodea columnas y bancos | Construido y medido: 0 fotogramas dentro de columnas en `61b47a6` (n = 1) y embarque exacto 24 de 24 en la medida del andén (`eb38a2b`). Pero nadie lo ha juzgado a ojo, cambia la coreografía de embarque publicada y con él los andantes van algo más rápido (máximo 2,10 u/s frente a 1,87–1,88; el tope de diseño es 2,44). Lo decide Rubén (§7) |

## 4. Las medidas del árbol que se publica (`61b47a6`)

### 4.1 Quién midió y cómo

Cinco agentes —medidor y verificador de la calle, medidor de la partida,
medidor y verificador del coste— la noche del 10 al 11 de diciembre (los
ficheros llevan fecha del 11). Integrado en `localhost:5400` y publicado en
`localhost:5403` a la vez; siempre Chrome headless por CDP con
`--mute-audio`. Calle y partida: perfil nuevo en cada carga y cola
intercalada integrado/publicado. Coste: un solo Chrome, cada pasada en una
pestaña nueva con el almacenamiento vaciado, en parejas alternando el orden.
Los builds de producción se sirvieron aparte (`localhost:5460` y `5466`).

| Medida | Fichero (`docs/rc/rc-0.2.4/`) | Verificación independiente |
|---|---|---|
| La calle desde la cabina, por rayo y por píxeles (57 cargas) | `personajes-2d-final-calle.json` | Sí, dentro del fichero (`_verificacion`): 24 cargas con medidor propio y visibilidad **por píxeles**. Veredicto: «se sostienen con correcciones» |
| La partida real: bucle de verdad, viaje, producción, formato móvil, fusibles | `personajes-2d-final-partida.json` | **No tuvo verificador propio.** Sus superposiciones se contrastan con las de la calle (§4.5) |
| Coste: GPU, CPU, arranque, memoria, en parejas alternando el orden | `personajes-2d-final-coste.json` | Sí (`_verificacion`): guiones propios para GPU, CPU y arranque. «Se sostienen con correcciones». **No repitió la memoria** |

Los tres medidores dan el mismo veredicto: **«se puede publicar con lo
declarado»**. Las correcciones de los verificadores —los dos de esta medida
y el del andén— están aplicadas en este informe y dichas donde tocan.
Consola: 57 + 24 cargas de la calle, 0 errores y 0 avisos sin contar el de
`THREE.Clock`.

La historia de las vueltas anteriores, con sus cifras:
`personajes-2d.json`, `-calle.json`, `-partida.json`, `-anden.json`,
`-cierre-calle.json`, `-vuelta6.json` y `-remate.json`.

### 4.2 Nada en 3D

- Por defecto, **0 mallas de persona** recorriendo el grafo de la escena: en
  4 de 4 arranques reales, en el viaje Tokio→Nara, en el build de producción
  y con `npclife=off`, `kids=off` y `walkaround=on`. Lo publicado tiene 6 (el
  grupo `hybrid-passengers-021`) y `?npc3d=on` devuelve esas mismas 6.
- Draws, medida del andén sobre `eb38a2b` (72 poses): ninguna pose con más
  draws; 12 con **6 menos** (Susukino y Nishiki, tres cámaras, dos horas);
  +60 triángulos en el resto.
- En `61b47a6`: +60 triángulos por pose en las series de coste; el
  verificador ve Susukino en andén pasar de 154 a 148 draws, y la pose de
  Nara a las 13:00 pasa de 136 a 130 (el medidor lo atribuye a las figuras
  3D que lo publicado anima allí; es también la única pose más barata en
  CPU).

### 4.3 La calle: cuánta gente se ve

Personas vistas por fotograma desde la cabina llegando a las 13:00 (14
fotogramas por llegada, n = 4 cargas por árbol, visibilidad por rayo).

| Estación | Integrado | Publicado | | Estación | Integrado | Publicado |
|---|---|---|---|---|---|---|
| Tokio | 23,39 | 10,73 | | Fukuoka | 5,34 | 4,64 |
| Susukino | 20,82 | 20,86 | | Nishiki | 1,14 | 0 |
| Kawasaki | 14,86 | 8,39 | | Kamakura | 1,07 | 1,29 |
| Nagoya | 11,18 | 6,48 | | Takayama | 11,66 | 0 |
| Hiroshima | 10,66 | 9,70 | | Nara | 11,05 | 0 |
| Dōtonbori | 9,82 | 8,39 | | Karuizawa | 9,63 | 0 |
| Kiyomizu | 0 | 0 | | Shirakawa-go | 0 | 0 |

- **Ninguna calle queda más vacía fuera del ruido**: los rangos por carga se
  solapan siempre. Con n = 8: Fukuoka 5,15 / 4,95; Kamakura 1,03 / 0,96 (con
  alguien a la vista en 69 de 112 fotogramas frente a 75 de 112); Dōtonbori
  9,52 / 8,46.
- **Corrección del verificador.** Con visibilidad por píxeles (≥ 4 px) y
  n = 3 los absolutos son más bajos y la ventaja, menor: Tokio 14,44 / 6,56
  (la razón, 2,2, coincide), Nagoya 5,39 / 4,64 (×1,16, no ×1,73), Fukuoka
  3,44 / 3,52, Kamakura 0,58 / 0,27, Kiyomizu 0 / 0. La conclusión se
  sostiene; las razones dependen de la ventana y del criterio.
- **Noche (22:00, n = 4).** En Karuizawa, Takayama, Nara, Kanazawa y Kōyasan
  el integrado tiene 2 personas vivas y se ven entre 0,71 y 1,71 por
  fotograma (máximo 2); en lo publicado no se ve a nadie (en Karuizawa tiene
  unas 5 personas vivas que no se ven; en las otras cuatro, ninguna).
  Kamakura: 10,7–12,6 vivos frente a 39,8–41,8, y a la vista 0,64–1,79 frente
  a 1,07–1,57. Nadie aparece ni desaparece a la vista en ningún árbol.
- **Fusibles apagados** (`&npclife=off&kids=off`) contra lo publicado, 6
  estaciones, n = 4: diferencias de −1,13 a +0,36 por fotograma, con los
  rangos por carga solapados en las 6. Quién pasea es `Math.random`: dos
  cargas no dan el mismo reparto.
- **Ciudad frente a rural, con el reloj corriendo** (partida, arnés, 8:00 y
  13:00 juntas, n = 2; publicado n = 1). Cabina: ciudad 15–34 vistos y
  19,1–36,7 movimientos/s; rural 5–15 y 2,9–10,9. Andén: ciudad 25,1–47,8/s;
  rural 1,9–12,7/s. Lo publicado, cabina: ciudad 11–27 y 6,6–13,9/s; rural 0.
- Kiyomizu y Shirakawa-go siguen sin nadie en la calle, como en lo publicado:
  detrás de un 石垣 solo asomaría la cabeza (AGENTS.md, «Personajes», 6).

### 4.4 Los colegiales, hora a hora

Llegada de 14 s con el reloj corriendo, n = 3 cargas (lo publicado, n = 1:
0 niños a todas las horas). Cada caso avanza el reloj 0,7 h: la columna
«6:00» cubre de 6:00 a 6:42, y así las demás. Cada celda: alumnos vivos,
máximo de cada carga.

| Zona | 6:00 | 7:30 | 8:30 | 10:00 | 12:00 | 15:00 | 16:30 | 18:00 | 20:00 | 22:00 |
|---|---|---|---|---|---|---|---|---|---|---|
| Tokio | 0 | 9, 8, 9 | 6, 8, 7 | 5, 5, 5 + 2 maestros | 0 | 7, 9, 8 | 8, 8, 7 | 0 | 0 | 0 |
| Nagoya | 0 | 7, 6, 6 | 5, 4, 6 | 3, 5, 4 + 2 maestros | 4, 4, 4 + 2 maestros | 6, 6, 6 | 9, 6, 8 | 0 | 0 | 0 |
| Takayama | 0 | 6, 6, 6 | 6, 6, 6 | 4, 4, 3 + 2 maestros | 4, 3, 3 + 2 maestros | 6, 6, 6 | 5, 6, 6 | 0 | 0 | 0 |
| Nara | 0 | 6, 4, 5 | 6, 4, 6 | 3, 3, 3 + 2 maestros | 3, 3, 3 + 2 maestros | 6, 4, 6 | 6, 5, 6 | 0 | 0 | 0 |
| Kamakura | 0 | 3, 0, 3 | 3, 3, 0 | 0 | 0 | 0, 3, 3 | 3, 0, 0 | 0 | 0 | 0 |
| Hiroshima | 0 | 6, 6, 6 | 6, 6, 6 | 0 | 0 | 3, 6, 6 | 3, 3, 3 | 0 | 0 | 0 |

- Tokio a las 12:00 da 0 en las tres cargas del medidor; el verificador vio
  3 alumnos sin maestro, nunca a la vista, en 1 de sus 3 cargas (§6, D11).
- **Se ven** (por rayo) en todas las cargas de todas sus horas en Takayama,
  Nara e Hiroshima; en Tokio a las 7:30 (3, 3, 3), a las 8:30 (4, 0, 6), a
  las 15:00 (0, 3, 0) y a las 16:30 (3, 3, 4). **En Hiroshima ese «se ven»
  es débil** (lo señaló el panel): a las 8:00, de 278 muestras de niño visto
  por rayo solo 18 son de cuerpo entero; 175 son medio cuerpo y 79 solo
  gorra, casi todas tras las piezas de la fila cercana (§4.6 y §6, D19). En **Nagoya llegando se ven
  menos** que antes (8:30: 0, 0, 0) y en **Kamakura nunca**: los dos
  declarados (§6, D8 y D9). El verificador, parado 30 s en el andén y por
  píxeles, sí ve 2–3 alumnos en Nagoya a las 8:30 en sus 3 cargas: el 0 es
  de la ventana de llegada de 14 s.
- **Arranque real** (bucle de verdad, 7:33–9:02, n = 4): 3–6 niños de la
  calle vistos por rayo desde la cabina. En el build de producción, 9 niños
  en encuadre.
- **Tamaño en formato de teléfono emulado** (viewport 844×390, DSF 3, n = 2;
  no es un teléfono real): un niño mide 22,2–23,7 px a 60 u y 12,9–15,0 a
  100 u; un adulto, 26,7–41,7 y 15,3–20,7. Son **píxeles físicos** de una
  pantalla DSF 3 (precisión del panel): en puntos CSS es un tercio, unos
  7,5–8 pt para un niño a 60 u, y como el juego dibuja con un tope de DPR 2,
  la GPU pinta a ese niño con unos 15–16 px que luego se escalan. Las gorras se distinguen a 56 u
  (`partida-telefono-cab-ninos-56u-zoom4.jpg`).
- **Un colegial del andén no cambia de ropa a la vista**: 0 cambios en el
  encuadre en 8 llegadas en marcha (Nara y Nagoya, cabina y exterior, salida
  18:57 y 19:57) ni en el viaje real. De las 8, solo las 4 de cabina tenían
  un colegial que juzgar: en las 4 de la cámara exterior los niños ya habían
  cambiado a las 17:19, fuera de vista. En cabina el cambio ocurre a
  5,3–11,7 u con la figura fuera del encuadre; aparcado con la cámara
  exterior, a las 20:04, el fotograma con y sin el cambio es idéntico (0
  píxeles: está detrás del tren). A las 23:00, 0 niños en andenes y calle.
  En `2413d75` una colegiala pasó a adulto a la vista llegando a Nara: era
  el hallazgo (c).

### 4.5 Vida, y gente encima de gente

Era el defecto grave de la medida anterior (`2413d75`): la vida había añadido
paradas y apartados que no preguntaban por nadie. La métrica: pares a menos
de 0,4 u durante 5 s o más, con uno de los dos a la vista, en casos de 60 s
a 5 Hz. **Ojo con el método**: el mismo árbol dio 4 y 15 pares en dos tandas
distintas, así que solo se compara dentro de una misma tanda intercalada; y
«≥ 5 s» es tiempo **acumulado**, no seguido (corrección del verificador).
Todo se midió en cinco estaciones (Tokio, Nagoya, Dōtonbori, Takayama y
Nara) y a las 8:00 y las 13:00: fuera de eso no hay medida.

| Árbol integrado | Quién mide | Casos por árbol | Integrado | Publicado o base, misma tanda |
|---|---|---|---|---|
| `2413d75` | medidor de la calle | 30 | **123** | 11 (publicado) |
| `917c411` (vuelta 6; medido en su rama, `59691ad`) | escéptico de la vuelta | 30 | 4 | 107 (`2413d75`) |
| rama del remate | escéptico del remate | 30 | 3 | 15 (`852f05e`) |
| **`61b47a6`** | medidor de la calle | 30 | **2** | 11 (publicado) |
| **`61b47a6`** | verificador (parado, píxeles) | 18 | **0** | 19 (publicado; 7 con 5 s seguidos) |
| **`61b47a6`** | medidor de la partida | 40 | **8**, los 8 en Nara | 15 (publicado) |

- Con 5 s **seguidos**, los crudos del medidor de la calle dan 0 frente a 4.
- El par más largo: 5,6 s en el integrado frente a 14,6 s en lo publicado
  (medidor de la calle; el verificador, 3,4 s acumulados y 1,0 s seguido).
  En la tanda de la partida, uno de 14,2 s en Nara.
- Ningún par de dos retenidos por una misma fila, ni de maestro con niño, ni
  con un niño. Adulto que no es maestro a menos de 0,9 u de un niño: 0.
- **Arranque de Tokio** (7:30, parado, 60 s, n = 6): 0 pares en las 6 cargas
  frente a 3–4 por carga en lo publicado.
- **Lo que queda está en Nara** (§6, D1 y D2): los 8 pares de la partida son
  adulto con adulto andando a 56–107 u (8:00: 0, 2, 3, 0 por carga; 13:00:
  0, 1, 0, 2), en una calle donde lo publicado no tiene a nadie. En Tokio,
  Nagoya, Dōtonbori y Takayama: 0 frente a 15.

El resto de la vida, en las dos tandas de `61b47a6`:

| | Calle, 30 casos: integrado / publicado | Partida, 40 casos: integrado / publicado | En `2413d75` (calle) |
|---|---|---|---|
| Fracción de vistos que se mueve de un segundo al siguiente | 0,48 / 0,29 | — | — |
| Caminantes quietos más de 20 s | 0 / 23 | 0 / 39 | — |
| Apariciones y desapariciones a la vista | 0 / 0 | 0 / 1 | 0 |
| Figura en pose fija sin ningún cambio, máximo | 0,6 s / 0 | — | 3,8 s |
| Deslizamientos (pose fija que se desplaza) | 7 / 0 | 13 / 0 | 13 |
| Caminantes que no salen de 3 u en 20 s | 2 / 0 (Nara) | 7 / 0 (Nara 6, Takayama 1) | 6 |

El verificador confirma el congelado de 0,6 s, las 0 apariciones (36 casos) y
los 0 pares adulto–niño. Su fracción que se mueve es 0,474 frente a 0,441
(parado y solo en Tokio, que es donde lo publicado tiene gente): la
diferencia es menor con su ventana. No reprodujo el caminante de Nara que va
y viene (su n de Nara es 6). Los deslizamientos no los introdujo el remate:
en su tanda dieron 16 en la rama frente a 15 en su base.

### 4.6 «A un niño se le ve entero o no se le ve»

- **Por rayo** sale «solo gorra» en el 8,1 % de las muestras del arranque de
  Tokio (441 de 5.419; en `2413d75`, el 3,5 %), casi siempre tras la
  barandilla del corredor. **Es un artefacto de la sonda**, y así lo corrige
  el verificador: la silueta real de un colegial termina a 0,728·h (mediana
  de 3.371 siluetas) y los dos medidores tiran el rayo de «gorra» a 0,94·h,
  o sea al aire.
- **Por píxeles**: de los 26 recortes del arranque a DPR 2, 25 son el niño
  casi entero y 1 parcial (`calle-recortes-arranque-tokio-dpr2.jpg`). El
  verificador: 0 gorras solas de sus 12 casos; y 5 muestras de 3.371 con solo
  la parte alta visible, que en las tres que miró son un niño tapado por
  **otro niño de su fila**, no por un muro. Estos juicios por píxeles son
  automáticos; a ojo solo se revisaron los recortes raros y la hoja del
  arranque.
- **Hiroshima a las 8:00 es el caso flojo** (lo señaló el panel; está en
  `personajes-2d-final-calle.json`, `p6_ninosTresRayosYPixeles`): de los 27
  recortes por píxeles de sus muestras «medio cuerpo» y «solo gorra», 7 son
  el niño casi entero, 16 no enseñan silueta y 4 nada. No sale ninguna gorra
  sola —no parece una infracción de la regla 11—, pero allí los colegiales
  quedan casi siempre tapados por las piezas de la fila cercana (D19).
- Lo que sí queda, y se declara (§6, D5–D7): la visera de un colegial junto
  al montante de la cabina en el primer segundo de la llegada (19 de 1.001 px,
  una muestra de 0,2 s); gorras de 1–3 px a 134–152 u en la vista exterior; y
  un niño a 138 u en Karuizawa que enseña 1–2 px.
- Adultos de los que solo se ve la cabeza en el arranque de Tokio (por rayo):
  18,15 % de las muestras frente a 22,72 % en lo publicado.

### 4.7 El andén

Medido con verificador sobre `eb38a2b` (`personajes-2d-anden.json`). Desde
entonces el código del andén solo cambió en cuándo un colegial cambia de ropa
(`368f624`, `917c411`, `61b47a6`), y eso se volvió a medir en `61b47a6`
(§4.4).

- **Vida al llegar** (cambios de pose por pareja de fotogramas, tren a
  ≤ 180 u, 8:00, n = 3): Tokio 1,68; Nagoya 2,10; Susukino 1,81; Nishiki
  0,27; Nara 0,54; Takayama 0,47. Lo publicado: 0,00 en las doce
  combinaciones. El verificador da Tokio 1,36 y Takayama 0,33 y pide dar la
  ciudad como un rango, 1,3–2,1: mismo orden.
- **Sube exactamente quien esperaba**: 36 de 36 llegadas en cabina en cada
  árbol, 24 de 24 por CCTV, y 24 de 24 con `?walkaround=on`. La comparación
  es entre quien está en la cola y quien sube, no entre quien se ve por rayo
  (desde la cabina, al abrir puertas, no se ve a nadie); el verificador
  añade que, durante la aproximación, no vio por rayo a nadie que luego no
  subiera. En el viaje real de `61b47a6`: 5/5, 14/14, 3/3 y 10/10, cuatro
  paradas «perfect».
- **Obstáculos**: la cola del integrado, 0 muestras dentro de una caja y 0
  tramos que crucen una (Tokio, Susukino, Nishiki, Nara). Quien sube y baja
  sí atraviesa columnas con el rodeo apagado —Susukino 6–8 personas por
  parada, Nara 4–7, Nishiki 1–2—, **igual que en lo publicado** (5–7, 3–7,
  1–3). Con `?walkaround=on`: 0.
- **Subidas a la GPU** en un viaje Tokio→Nara (unos 21.300 fotogramas):
  media 1,57–1,60 KB por fotograma frente a 2,33–2,42 en lo publicado;
  fotogramas que suben un atributo entero, **0 %** frente a 13,0–13,5 %.
- **Parado en cabina la cola no se ve** (queda al lado del tren, detrás del
  maquinista): 0 visibles en 36 de 36 paradas en cada árbol. La vida del
  andén se ve llegando, o desde la cámara de andén o la exterior.

### 4.8 La partida real

`61b47a6`, bucle de verdad sin arnés (`personajes-2d-final-partida.json`).

- **Arranque** (n = 4 por árbol, 40 s por cámara): 0 errores de consola en
  los dos árboles; 0 mallas 3D; 0 cambios de fila a la vista.
- **Viaje Tokio→Nara** (n = 1): cuatro paradas «perfect», suben todos los que
  esperaban y nadie de más. Al parar: Yokohama 63 personas de la calle a la
  vista (39 en lo publicado), Susukino 59 (50), Nishiki 8 (0), Nara 14 (0).
  La consola solo tiene avisos de `navigator.vibrate` (1.058 y 1.072): un
  artefacto del headless.
- **Producción**: `dist` servido en `localhost:5460/tokyo-loop/`. La línea de
  versión dice «v0.2.4 · 61b47a6»; 0 errores JS; 0 mallas 3D; el service
  worker activado y controlando la página con la caché `tokyo-loop-c1da60cf`.
- **Noche y lluvia** (n = 1): Dōtonbori a las 22:00, sin niños, suben 7 de 7;
  Nagoya con lluvia a las 8:00, con niños, suben 12 de 12.
- **Fusibles** (n = 1): `kids=off` deja 0 niños; `npclife=off` baja la
  fracción que se mueve a 0,231 en Susukino (lo publicado, 0,29);
  `walkaround=on` deja 0 fotogramas de gente dentro de columnas frente a 65
  (Susukino) y 3 (Nishiki) por defecto.

### 4.9 Coste

`personajes-2d-final-coste.json`. Todo en un Mac (Metal por ANGLE) y en dev,
en parejas alternando el orden, publicado e integrado servidos a la vez.

**GPU: ninguna diferencia supera el ruido.** Mediana de la diferencia
integrado − publicado, 8 parejas:

| Serie | Medidor | Verificador |
|---|---|---|
| Mediodía, 11 estaciones, cabina | +0,20 % (de −2,12 a +6,06; más caro en 4 de 8) | +0,15 % (de −0,78 a +1,02; 5 de 8) |
| Noche, 6 paradas de ciudad | +1,1 % (de −3,0 a +3,82; 5 de 8) | −0,02 % (de −0,68 a +0,85; 4 de 8) |
| Llegada a las 8:00, con la calle llena | +0,39 % sin `tokyo-40` (de −1,17 a +1,09; 5 de 8); con las 12 poses, −1,53 % | +0,76 % (de −0,66 a +2,09; 5 de 8) |
| Cámara de andén a las 8:00 (serie extra del verificador) | — | −0,12 % (de −1,64 a +1,32; 4 de 8) |

En la serie de andén hay 114–154 personas en el frustum en el integrado
frente a 82–141. El verificador corrige un detalle: la «primera pose
bimodal» que el medidor excluye es un artefacto de ser la primera medida de
la página; con una medida de descarte desaparece y la conclusión no cambia.

**CPU: `Passengers.update` cuesta más, y se declara** (§6, D15).

| | Publicado | Integrado | Diferencia |
|---|---|---|---|
| Media de 9 poses (medidor, 6 parejas) | 10,65 µs | 25,17 µs | +139,5 % (de +127 a +149; 6 de 6) |
| Solo poses de ciudad (verificador, 4 poses, n = 3) | 10,09 µs | 29,13 µs | +188,8 % (3 de 3): **≈ ×3** |
| De eso, la calle (`updateStreet`, medidor) | 7,88 µs | 22,73 µs | +188 % |
| p99 por frame, mediana (medidor) | 25 µs | 60 µs | |
| Máximo por frame (medidor) | 365 µs | 860 µs | un pico suelto en `nagoya-8` |
| Frame entero del arnés | 0,602 ms | 0,608 ms | +0,73 % (verificador: +1,79 %), dentro del ruido |

- Las medias usan todos los frames; el p99 y el máximo, sin los 60 primeros.
  Solo se midió `Passengers.update`, no el resto de la CPU.
- En tamaño: 25 µs son el 0,15 % de un frame de 16,7 ms; el pico de 0,86 ms,
  el 5 %. Son cifras de un Mac: en un teléfono no se ha medido.
- La vuelta 6 y el remate encarecieron el `update` un 13,2 % sobre `2413d75`
  (22,22 → 25,77 µs en la misma tanda a tres árboles): es el precio de las
  guardas que quitan las superposiciones.
- `nara-13` es la única pose más barata en el integrado (24,0 → 10,3 µs).

**Arranque: la calle tarda unos 120 ms más en construirse** (D15).
`buildMs.street`: 110,3 → 232,3 ms de mediana (8 de 8 parejas); el
verificador, 108,7 → 225,0 ms. El plan pasa de 32,4 a 143,8 ms y la rejilla
de 44,5 a 54,9 ms. El resto de constructores no cambia (1.390,2 frente a
1.391,5 ms), así que el mundo entero pasa de ≈ 1.500 a ≈ 1.624 ms en ese
Mac: +8 % (la cuenta es de este informe). Con `&npclife=off&kids=off`,
104,3 ms. El objetivo de bajar de 200 ms **no se cumplió** (era 297 ms en
`2413d75`).

**Memoria** (build de producción, instantánea del heap tras GC, 4 parejas;
solo el medidor): búferes de typed arrays 23,41 → 23,60 MiB (+0,19 MiB,
+0,81 %); heap JS 17,05 → 17,31 MiB. No es la memoria total del proceso ni
la de la GPU. La rejilla de obstáculos ya no queda retenida en producción
(en dev la retiene a propósito el medidor por rayo: 14,7 MiB).

**La batería**: `npm test` 1.205 de 1.205 en 55,4 s (59,2 s de reloj) y
`npx tsc --noEmit` limpio, sobre `61b47a6`; el mundo, idéntico a la
referencia en las cuatro estaciones (`?canon&checkWorld`) y el plan de la
calle, idéntico en 12 de 12 configuraciones (`personajes-2d-remate.json`,
`integrador`). Repetida con el cambio de `vite.config.ts`: 1.205 de 1.205 en
54,1 s, 57,7 s de reloj, y `npm run build` correcto
(`personajes-2d-final-integrador.json`). Está al borde del minuto: se
declara (D15).

**Un defecto de herramienta que encontró el verificador, ya arreglado.** Los
dos servidores de desarrollo decían `eb38a2b` como commit: vite calcula la
etiqueta una vez al arrancar, y la pedía al directorio desde el que se lanzó,
no al árbol servido. El verificador demostró por contenido (hash de cuatro
fuentes) que lo servido era `61b47a6` y `3e39ec6`: las cifras valen. Ahora
`vite.config.ts` pregunta al propio árbol, y los dos servidores se reinician
antes del panel para que cada uno lleve la etiqueta del suyo. Dos límites
que siguen: un dev abierto durante un commit conserva la etiqueta vieja
hasta que se reinicia, y una copia sin `.git` metida dentro de otro
repositorio hereda el commit de ese repositorio.

## 5. De qué commit es cada medida

| Sección | Commit medido | ¿Vale para lo que se publica? |
|---|---|---|
| §4.2: las 0 mallas 3D y los draws de las series de coste | `61b47a6` | Sí |
| §4.2: «12 poses con 6 draws menos»; §4.7 andén (vida al llegar, embarque, obstáculos, subidas); §3: el embarque 24 de 24 del rodeo | `eb38a2b` | Sí, con una salvedad: después el andén solo cambió en el relevo de ropa de los colegiales, medido de nuevo en `61b47a6` (§4.4). El embarque se volvió a ver en el viaje real |
| §4.3 calle, §4.4 colegiales, §4.5 vida, §4.6 niños, §4.8 partida, §4.9 coste | `61b47a6` | Sí: es el código que se publica |
| Batería, mundo y plan | `61b47a6` (y la batería, otra vez con el cambio de `vite.config.ts`) | Sí |
| La tabla de la historia de §4.5 | `2413d75`, `59691ad` (= `917c411`), rama del remate | Es historia: cada fila se compara solo con su propia tanda |

## 6. Lo que queda declarado

**Nuevo en esta entrega (lo publicado no lo tenía):**

- **D1. Dos adultos superpuestos en la calle de Nara.** 8 pares en 40 casos
  (partida), 2 en 30 (calle), 0 en 18 (verificador). A 56–107 u, andando; el
  más largo, 14,2 s. Lo publicado no tiene a nadie en esa calle.
- **D2. Caminantes que van y vienen sin avanzar.** 7 en 40 casos (Nara 6,
  Takayama 1) en la partida; 2 en 30 en la calle (Nara, dentro de 2,4–2,8 u
  durante unos 20 s). Es el confinamiento de Nara —un tramo entre el final
  de un camino y una fila de niños en reposo— que el remate dejó a medio
  arreglar. D1 y D2 son probablemente lo mismo.
- **D3. Deslizamientos cortos**: una figura en pose fija se desplaza. 7 en 30
  casos (calle) y 13 en 40 (partida), frente a 0 en lo publicado; en el
  arranque real, 1 de 4 cargas (un adulto a 97,5 u se desplaza 0,47 u).
- **D4. Una figura en pose fija hasta 0,6 s**, en el límite sin pasarlo.
- **D5. La visera de un colegial junto al montante de la cabina** en el
  primer segundo de la llegada (Nara y Takayama, 8:00): una muestra de 0,2 s.
- **D6. Gorras de 1–3 px** de niños a 134–152 u en la vista exterior, y un
  niño a 138 u en Karuizawa desde la cabina (1–2 px).
- **D7. Un niño de una fila tapado por el de delante**: dos gorras apiladas,
  una muestra (5 de 3.371).
- **D8. Nagoya: llegando se ven menos colegiales** que en `2413d75` (a las
  8:30, 0, 0, 0 frente a 5, 3, 6; parado sí se ven 2–3). Es el precio del
  velo por plaza (AGENTS.md, «Personajes», 11): los caminos de fila
  elegibles pasan de 330 a 213, Uji y Shirakawa-gō se quedan sin colegiales
  y Ginza sin un camino de fila que la cabina vea (`SISTEMAS-0.2.4.md` §23).
- **D9. Kamakura: los niños están vivos y no se ven nunca**; la gente de su
  calle, dentro del ruido contra lo publicado.
- **D10. El maestro de la excursión va a menos de 0,9 u de un niño**
  (Takayama y Nara, 13:00). Ningún otro adulto lo hace.
- **D11. Tres alumnos sin maestro vivos en Tokio a las 12:00**, en 1 de 3
  cargas del verificador. Nunca a la vista. Apunta al salto de reloj del
  arnés (de 8:30 a 12:00 con la fila aún viva); en el juego el reloj es
  continuo. No se investigó más.
- **D13. El andén.** En Nara la cola **pasea rara vez** con las cajas del
  pase de arte puestas: el medidor no la vio apartarse más de 0,58–1,23 m de
  su plaza (3 cargas por hora); el verificador vio paseos de 3,5 a 5,4 m en
  4 de 12 cargas a mediodía y ninguno en 6 a las 7:00. Los paseos del andén
  solo se ven con la cámara de andén y el tren lejos: desde la cabina,
  llegando, nadie se aparta más de 0,23 m de su plaza. (El medidor apuntó
  además que a las 8:00 los niños de Takayama se mueven más por persona que
  los adultos de ciudad; su verificador no lo reproduce —0,178 por figura
  frente a 0,211 en Tokio y 0,244 en Susukino— y aquí **no se afirma**.)
- **D14. Tokio a las 8:00 tiene algo menos de gente a la vista que en
  `2413d75`** (32,2 frente a 36,0 en la vuelta 6): las guardas contra las
  superposiciones paran a quien iba a pisar a otro. Y el grupo de colegiales
  del arranque de Tokio **espera junto** (集合場所) en 2 de las 4 cargas del
  arranque real; en las otras 2 sale andando en fila (18,6 y 28,1 u). Espera
  cuando no tiene un camino que la cabina vea entero: es el velo, a
  propósito.
- **D15. Coste**: `Passengers.update` ×2,4 de media y ≈ ×3 en ciudad (unos
  +20 µs por frame), con picos sueltos de hasta 0,86 ms; unos +120 ms de
  arranque; la batería, al borde del minuto de reloj en reposo (54–55 s) y
  **por encima con la máquina cargada**: tres jueces del panel la corrieron
  mientras los otros capturaban y les dio 63,0, 63,8 y 65,7 s (1.205 de
  1.205 las tres veces).
- **D16. Tests**: un mutante sobrevive (`nearAt`, último cubo; el plan da lo
  mismo con él); el plan de la calle está congelado en una copia
  (`test/support/streetPlanReference.ts`); un niño que espera y cuyo paso
  forzado no encuentra sitio puede quedarse quieto hasta 21,6 s; el test
  «llegando, como mucho medio paso» falló una vez en la vuelta 6 por el azar
  de las colas y, repetido 40 veces, 0 de 40.
- **D17. En las variantes de fusible de la partida (n = 1)** el recuento de
  Susukino sale 13 de 12 con `npc3d=on` y 14 de 13 con `npclife=off`. La
  medida del andén, con n = 3, dio embarque exacto 18 de 18 con
  `npclife=off`. No se investigó.
- **D18. Con `?walkaround=on` (apagado por defecto)** quien sube y baja anda
  algo más rápido que en lo publicado: máximo 2,10 u/s en Nara y 2,02 en
  Susukino, frente a 1,87–1,88.

- **D19. Hiroshima: los colegiales de la calle quedan casi siempre tapados**
  por las piezas de la fila cercana a las 8:00 (18 muestras de cuerpo entero
  de 278). Lo encontró el panel en las cifras del medidor; el informe no lo
  decía.
- **D20. Con `?street=off` (un fusible de A/B, apagado por defecto) la
  rejilla de obstáculos queda retenida**: unos 15 MiB en el estático
  `ObstacleGrid.asked`, que con ese fusible solo tocan los 袖看板 y nadie
  suelta. Lo encontró el panel leyendo el código y lo comprobó en dev. Por
  defecto se suelta (comprobado). No se arregla en esta entrega para que lo
  publicado sea exactamente el código juzgado: es una línea, la primera de
  la siguiente tanda.

**Lo que se pidió y se consigue solo en parte:**

- **D12. El bullicio ciudad/rural se nota poco a simple vista**: en cabina, a
  80 u, la gente de ciudad mide 5–15 px y queda tras vallas y casas. Y **el
  mercado de Nishiki se ve tranquilo** (8 vistos, 0–2 de 17 moviéndose). El
  medidor lo marca como ya presente en lo publicado: allí lo rural estaba
  vacío y Nishiki no tenía a nadie en la calle. No es peor que antes; no es
  todavía lo que Rubén pidió.

**Igual que en lo publicado (no lo arregla esta entrega):**

- Kiyomizu y Shirakawa-go, sin nadie en la calle.
- Parado en cabina, la cola no se ve; desde la CCTV y la exterior la cola
  apenas se distingue.
- Un recién llegado a la cola aparece a la vista en las cámaras de andén y
  exterior (1–2 por carga, en los dos árboles).
- Quien sube y baja atraviesa columnas y bancos (el rodeo se publica apagado).
- Una plaza de la cola de Susukino queda a menos de 0,2 u de una caja de
  obstáculo, sin entrar nunca, en 1 de 3 cargas de cada árbol.
- Las cabezas de adultos que asoman sobre los bloques oscuros de Tokio (por
  rayo, 18,15 % de las muestras; lo publicado, 22,72 %).
- **El rumor de calle no sigue a la gente que se ve** (lo comprobó el panel
  en el código; esta entrega no toca el audio): sigue la urbanidad de la
  zona, no el bullicio nuevo. En Tokio y las zonas de negocios se ve hasta
  el doble de gente con el mismo rumor (un 32 % del pico), y el mercado de
  Nishiki tiene gente y rumor 0. En las zonas tranquilas, Kiyomizu y
  Shirakawa-go lo que se ve y lo que se oye coinciden; ningún sitio suena a
  multitud estando vacío. Tampoco sigue la hora.
- En la vista de cabina clásica a 667 px de ancho, el panel «A BORDO» tapa la
  plaza más cercana de la cola (ahora, a veces, un colegial; en lo
  publicado, un adulto).

**No medido:**

- **Nada en un iPhone**: solo se emuló el formato 844×390. GPU, CPU y
  arranque son de un Mac en dev; en el build de producción solo la memoria,
  que no es la total del proceso ni la de la GPU, y que el verificador no
  repitió. Tampoco la CPU fuera de `Passengers.update`.
- Vida y superposiciones fuera de cinco estaciones (Tokio, Nagoya,
  Dōtonbori, Takayama, Nara) y de las 8:00 y las 13:00.
- Los cruces breves: dos caminantes a menos de 0,4 u durante menos de 5 s no
  cuentan como par en estas medidas, y no se ha contado cuántos hay.
- El rodeo (`?walkaround=on`) a ojo: solo que nadie entra en columnas.
- La partida no tuvo verificador independiente; el viaje real, la noche, la
  lluvia, los fusibles y producción son n = 1; ciudad/rural, el formato de
  teléfono y el arnés, n = 2.
- El relevo de ropa parado literalmente a las 19:10 (la llegada más temprana
  con niños fue a las 19:49).
- El recorte en píxeles de los pares de Nara (el guion se colgó dos veces).
- El audio **a oído**: el desajuste del rumor de calle está leído en el
  código (arriba), no escuchado.
- La calle desde la cámara exterior: «ninguna calle más vacía» solo se midió
  desde la cabina. Un juez contó a ojo, con n = 2, menos figuras en la plaza
  de Nagoya a las 13:00 desde fuera (5–7 frente a 8–10).
- Un artefacto del arnés que declaró el escéptico del remate: unos 4 s
  después de cada `__pose` una plaza salta unos 135 u y cuenta como
  «aparición a la vista», en los dos árboles.

## 7. Lo que solo puede decidir o hacer Rubén

1. **Jugarlo en su móvil** y decir si la gente se mueve lo que quería y si
   los colegiales son los que tenía en la cabeza.
2. **Nara** (D1, D2): se publica declarado, o se le da otra vuelta antes.
3. **El rodeo** (`?walkaround=on`): mirarlo en Susukino y decidir si se
   enciende (quita los 65 fotogramas dentro de columnas; cambia la
   coreografía publicada y acelera un poco a los andantes, D18).
4. **Lo rural**: en las zonas tranquilas la gente va por un camino pegado a
   la valla del corredor (AGENTS.md, «Personajes», 5). Si esa hilera junto a
   la vía es su idea de «sosegado» o le sobra.
5. Siguen pendientes de antes, y no son de esta entrega: las dos sondas en el
   iPhone, las cuatro preguntas de las tiendas, la vista de cabina por
   defecto y 戸締 → 戸閉.

## 8. Lo que se le pide al panel

Una nota de 0 a 10 y un veredicto sobre **publicar `61b47a6` con los valores
por defecto de §3 y lo declarado en §6**. En concreto:

- ¿Se cumple cada una de las cuatro cosas que pidió Rubén (§1)?
- ¿Algún defecto de §6 debería bloquear en vez de declararse? En especial D1
  y D2 (Nara), D12 (el bullicio a simple vista) y D15 (coste).
- ¿Los cuatro valores por defecto son los correctos?
- ¿Falta algo en §6 que los medidores encontraron y este informe calla?
- Qué se le dice a Rubén, en tres frases que no adornen nada.

Se publica con 7 de 7 notas ≥ 8.

## 9. Lo que dijo el panel

Acta: `aceptacion-personajes-2d.md` (votos completos, defectos y lo que
comprobó cada uno, en `aceptacion-personajes-2d.json`). Los siete juzgaron
`61b47a6` servido en `localhost:5400` contra lo publicado en
`localhost:5403`, cada uno con sus propias series y con el reloj corriendo.

**7 de 7 con un 8. Ningún bloqueo.** Los siete responden lo mismo a las
cuatro peticiones: todo en 2D, sí; se mueven más, sí; colegiales, sí;
bullicio en ciudad y sosiego en lo rural, **en parte**. Los cuatro valores
por defecto, firmados (seis de acuerdo y una abstención en `walkaround`, «no
es mi área»).

Lo que dejaron como «arreglar antes de publicar si es barato», y qué se hizo:

| Quién | Qué | Hecho |
|---|---|---|
| Sam | El informe callaba que en Hiroshima a las 8:00 los colegiales quedan casi siempre tapados | Sí: §4.4, §4.6 y D19 |
| Lena | Los tamaños «en teléfono» son píxeles físicos DSF 3, y el informe no lo decía | Sí: §4.4 |
| Marco | `?street=off` retiene la rejilla (15 MiB); se arregla con una línea | **No**: es código, y se publica exactamente el código juzgado. Declarado (D20), primero de la siguiente tanda |
| Diego | El rumor de calle no sigue a la gente nueva | Declarado en §6; es de la siguiente tanda (un fusible nuevo de audio) |
| Marco, Diego, Sam | La batería pasa del minuto con la máquina cargada | Declarado en D15 |
| Sam | La calle no está medida desde la cámara exterior | Declarado en «No medido» |

Lo que el panel añadió y este informe no tenía, todo para la siguiente tanda:

- **Lo primero que se ve no enseña la mejora** (Aiko): en el arranque de
  Tokio desde la cabina los colegiales son un racimo de 3–5 px amarillos tras
  la barandilla y la gente de la acera derecha está de pie.
- **Clones** (Yui): todos los niños visten igual y todas las niñas también,
  y eso se lee como uniforme de colegio privado; en Nara, tres adultos de la
  misma fila de la hoja juntos. La gorra y la línea de borde del andén
  comparten casi el mismo amarillo.
- **Japonesidad** (Aiko, Haruto): en la excursión llevan la ランドセル y no una
  mochila de excursión; el 通学帽 amarillo es del que va andando en 集団登校,
  y en la cola del tren hay a veces un colegial solo con él.
- **Lo rural, demasiado ordenado** (Haruto, Yui): una hilera de 7–8 personas
  alineadas junto a la valla, muchas con la misma chaqueta roja; se parece
  más a gente mirando trenes que a un pueblo sosegado. Es la pregunta 4 de §7.
- **Bucles O(n²) en el paso de la calle con colegiales** (Marco): encajan con
  los picos de 0,86 ms de Nagoya a las 8:00; es una hipótesis, no una medida.
- **La vida del andén desde la CCTV no se distingue a tamaño de teléfono**
  (Lena), y a 667 px el panel «A BORDO» tapa la plaza más cercana de la cola.

Lo siguiente, por lo que más se repite: que Rubén lo juegue en su iPhone
(seis de los siete); Nara (Aiko, Haruto, Lena, Sam); que el bullicio y el sosiego se
lean a escala de pantalla, cerca de la vía y no a 100 u (Aiko, Yui, Haruto,
Lena); variedad de ropa en niños y vecinos (Yui, Haruto); el rumor de calle
siguiendo a la gente (Diego); los bucles de la calle, el plan y la batería
(Marco, Sam).

## 10. Después de la aceptación: vueltas 10–12 (2026-12-11)

Lo que sigue NO lo juzgó el panel del §9. Son tres vueltas de corrección
sobre las deudas que dejó, cada pista con un ingeniero y un escéptico que
intenta romperla; la última, además, con un integrador que midió con la
máquina sola y un verificador que atacó la fusión. Registros enteros:
`docs/rc/rc-0.2.4/personajes-2d-vuelta10-plan.json`, `-vuelta11.json` y
`-vuelta12.json`. Detalle técnico en `docs/SISTEMAS-0.2.4.md` §23.1.

**En llano: nada de lo que entró se ve ni se oye.** El juego que queda
publicado después de estas vueltas se ve y suena exactamente como el que
aceptó el panel del §9. Lo que cambia está por dentro (una fuga de memoria
con un fusible de A/B, una batería de tests más corta y un tropiezo del
motor de JavaScript de Chrome que ya no ocurre), y **no hace que el juego
vaya más rápido de media**. Las pruebas de que no cambia nada: trazas de los
búferes de la calle idénticas byte a byte en 288 recorridos × 2400
fotogramas con la vida encendida, apagada y con solo niños; plan de plazas
idéntico; `checkWorld` idéntico en las cuatro estaciones del año; HUD
idéntico en 360 de 360 muestras de una conducción. Un segundo panel de los
siete (ronda 2, §10.3) lo volvió a comprobar por su cuenta antes de
publicar. Si en un iPhone se nota algo, nadie lo sabe: todo está medido en
Chrome.

### 10.1 Qué pasó con cada deuda

| Deuda del panel | Qué se hizo | Estado |
|---|---|---|
| `?street=off` retiene la rejilla (D20, Marco) | `ObstacleGrid.asked` solo se apunta dentro de la ventana del plan | **Arreglado** (`c27d66c`) |
| La batería pasa del minuto con la máquina cargada (D15) | Los cuatro barridos largos pasaron a `scripts/measure/npcSweeps.ts`; de 54–57 s a 28–32 s en reposo (con siete jueces cargando la máquina volvió a dar 90–107 s) | **Arreglado** (`029219f`) |
| Bucles O(n²) y picos de 0,86 ms en Nagoya (Marco, «hipótesis») | La hipótesis era **falsa**. La peor racha era una tormenta de desoptimización de V8 (un campo entero que recibe su primera fracción); arreglada con `doubleFields()` | **Quitada la tormenta, no los picos** (`9c7923e`): 127–138 → 13–15 líneas de `--trace-deopt` en los fotogramas 2530–2560 de la llegada a Nagoya (el juez de rendimiento de la ronda 2, contando solo bailouts y marcados en los fotogramas 2400–2700, obtuvo 70 y 69 → 10 y 13: la dirección es la misma, la cifra depende de qué se cuente). Queda un resto en ese fotograma (un bailout «not a Smi» y 5 líneas más). La media, el máximo y el frame entero **no** cambian; solo medido en Chrome |
| El coste de fondo de la vida (D15: ×2,4 de media, unos +20 µs por frame) | — | **Sin tocar**: 25,2 → 25,0 µs de media en 9 poses, es decir, igual |
| El arranque: la calle se construye en más tiempo | No se encontró un punto caliente único | **No hecho** (225–236 ms antes y después) |
| Nara: gente encima de gente y caminantes que van y vienen (D1, D2) | Una pista entera, tres vueltas | **No integrado** — §10.2 |
| Lo primero que se ve (Tokio parado) no enseña la mejora | Los quietos son plazas STAND del plan; cambiarlo pide un dado nuevo en el plan | **No hecho**: es un cambio deliberado del plan y lo decide Rubén |
| Clones, ランドセル en la excursión, la hilera rural, el rumor de calle | — | **Sin tocar**: son decisiones de Rubén (§7) o de una tanda de arte/audio |
| El bullicio de ciudad y el sosiego rural se leen poco a escala de pantalla (D12; lo pidieron Aiko, Yui, Haruto y Lena) | — | **Sin tocar**: sigue cumplido solo en parte |
| Hiroshima a las 8:00: los colegiales, casi siempre tapados (D19) | — | **Sin tocar** |
| Tests (D16): un mutante que sobrevive; un niño que puede esperar quieto hasta 21,6 s; el test «llegando, como mucho medio paso», que fallaba por azar | El test fallaba 1 de cada 200 veces (medido; a un juez de la ronda 2 le falló dentro de `npm test`, que el despliegue ejecuta antes de construir). Ahora va sembrado: 0 de 200, y sigue fallando si se quita el medio paso | **Arreglado el test**; el mutante y el niño que espera, sin tocar |
| Recuentos de Susukino con n = 1 (D17) y el paso más rápido con `?walkaround=on` (D18) | — | **Sin tocar** |
| Que Rubén lo juegue en su iPhone (seis de los siete del §9) | — | **Pendiente de Rubén**: nada de estas vueltas está medido en un iPhone |

### 10.2 La calle de Nara: por qué no está integrada

La rama `rc/npc-v12-calle` (`f943012`; fusionada con lo demás en
`rc/npc-v12-integ` = `5c75ed4`) hace que un adulto «acorralado» entre una
fila de niños parada y el final de un camino sin lado libre se dé la vuelta
una vez y espere de pie, vivo, en vez de ir y venir y pisarse con otros.
Medida en el navegador contra la base, tanda intercalada, 60 s a 5 Hz desde
la cabina, por dos personas distintas:

| Nara 8:00, 12 + 12 cargas | Base (lo publicado) | Rama | Quién |
|---|---|---|---|
| Pares a < 0,4 u ≥ 5 s acumulados | 15 | **0** | integrador |
| | 7 | **0** | verificador |
| Caminantes que van y vienen | 16 | **0** | integrador |
| | 6 | **0** | verificador |
| Caminantes de pie ≥ 20 s | 0 | 4 | integrador |
| | 3 | 5 | verificador |
| Pares de quietos a < 1,5 u ≥ 5 s | 0 | 3 (uno de 19,4 s) | integrador |
| | 3 | 5 | verificador |
| Fracción de vistos que se mueve | 0,39 | 0,38 (0,97×) | integrador |
| | 0,46 | 0,41 (0,89×) | verificador |

En la réplica de node con 60 semillas (901–960): pares ≥ 5 s de 56 a 2, y
la racha seguida más larga de 28,2 s a 15,2 s.

Es decir: **quita lo que se pedía quitar y a cambio deja más gente quieta**,
que es justo de lo que se quejó Rubén («están estáticos»). Y quedan dos
mecanismos abiertos, raros (uno de cada 60 semillas cada uno) pero a la
vista: dos acorralados sueltos que se plantan en el mismo punto (semilla
760: 0,03 u durante 6,0 s) y una pareja acorralada que se queda de pie
encima de un plantado del plan (semilla 944: 15,2 s seguidos). Los tres
revisores de la última vuelta dijeron «integrar con arreglos», no
«integrar».

Lo que dice el ojo, escrito por quien la midió: «no hay un cambio a simple
vista»; la mejora es de tiempo (los pares encimados ya no duran) y no se ve
en una foto. El verificador encontró además un racimo de tres adultos
quietos pegados a los colegiales junto a la valla, donde la base tenía a la
gente dispersa. Y pidió declarar que los quietos de más no son solo de Nara
a las 8:00: en Nara a las 13:00 contó 2 caminantes de pie ≥ 20 s donde la
base tenía 0 (15 frente a 0 en la réplica de node), y en Tokio a las 8:00, 2
pares de quietos donde la base tenía 0 (el más largo, 15,8 s).

Con la vida encendida, 226 de 288 trazas divergen de las de la base de la
vuelta (`029219f`) en todas las estaciones menos Kiyomizu: no es un cambio
«de Nara». Con la vida
apagada y con solo niños, las trazas siguen idénticas byte a byte. El coste
de `update()` sube entre un 1 % y un 4 % en node (décimas de microsegundo).

**Por eso no entra tal cual.** La regla de la casa (AGENTS.md, 0.2.4, 13) es
que una novedad que cambia lo que se ve la decide una mirada a ciegas sobre
el build integrado, y después el panel entero. Hasta entonces Nara sigue
como está publicada y declarada (D1 y D2). La mirada a ciegas se hizo: §10.4.

### 10.3 El panel, ronda 2 (2026-12-11)

Los siete volvieron a juzgar, esta vez una sola pregunta: ¿el árbol con el
plan y los picos dentro cambia algo para el jugador, dice la verdad lo que
se cuenta, se publica? Candidato `9dd221a` (código `9c7923e`) servido al
lado de lo publicado (`3738bf0`), más los dos builds de producción. Acta y
votos: `aceptacion-optimizacion-ronda2.md` y `.json`.

**Siete de siete: un 9 (Aiko) y seis 8, ningún bloqueo.** Lo que comprobó
cada uno por su cuenta: 11 escenas con el reloj corriendo, idénticas al
número en reloj, luces, faro, niebla, túnel y HUD (Aiko); el diff de código
entero atacado campo a campo, trazas idénticas, `?street=off` suelta la
rejilla (Marco); 52 de 52 imágenes idénticas píxel a píxel con los dados
sembrados, incluidos el anochecer, el túnel, la ventisca y la lluvia (Yui);
el audio cambia en una línea del constructor, antes de que exista ningún
nodo (Diego); una conducción real de cuatro paradas, 11 480 fotogramas sin
una diferencia en el HUD ni en el servicio (Haruto); reloj y cámara de andén
correctos a tamaño de teléfono, en los tres idiomas, con saltos de hora y
pausa (Lena); la actualización del service worker de lo publicado al
candidato, navegando de verdad: crea su caché, borra la anterior y no toca
las de otros proyectos (Sam).

Lo que el panel pidió corregir antes de publicar, y se corrigió en este
mismo documento: decir en llano que la entrega no se ve ni se oye; no llamar
«arreglado» a lo que solo quita la tormenta; el rango honrado de la batería
(28–32 s, no «~28»); las deudas que la tabla callaba; la base mal nombrada
de las 226 trazas; y el test del andén que fallaba por azar.

Lo que nadie pudo comprobar: nada en un iPhone, y nada escuchado.

### 10.4 La mirada a ciegas sobre la calle de Nara (2026-12-11)

Catorce escenas (seis de Nara, ocho de otras estaciones), 60 s de juego cada
una desde la cabina, sacadas de los dos árboles con **los mismos dados**
(`Math.random` sembrado igual: el primer fotograma es idéntico y lo que
difiere después es el comportamiento, no la suerte). Cinco jueces sin
contexto, cada uno con su mirada (vida, defectos, calle japonesa, tamaño de
teléfono, sin contexto), solo imágenes X/Y y el lado sorteado en cada
escena. Resultado entero, clave y tres hojas de muestra:
`ciego-calle-nara/`.

| | Prefieren la rama | Prefieren lo publicado | «No veo diferencia» |
|---|---|---|---|
| Nara (6 escenas × 5 jueces) | 3 | 1 | **26** |
| Resto (8 × 5) | 3 | 0 | **37** |

**No se ve.** 63 de 70 votos son «no veo diferencia» y las siete
preferencias llevan la seguridad más baja. Los recuentos de los jueces
tampoco separan los lados: adultos que no se mueven de sitio, 21 y 21 en
Nara (100 y 99 en el resto); personas que van y vienen, 62 y 62; pares
encimados, 31 la rama y 33 lo publicado.

Lo que eso dice, sin estirarlo:

- **El miedo que la dejó fuera no se confirma a la vista**: los quietos de
  más que cuentan los medidores no los ve nadie.
- **La mejora tampoco se ve.** Los pares que dejan de pisarse y los
  caminantes que dejan de ir y venir están en los medidores, no en lo que
  un jugador distingue en un minuto, ni ampliado ni a tamaño de teléfono.
- La regla que se fijó antes de mirar («sigue solo si en Nara la prefieren
  más votos y más escenas que a lo publicado, y fuera no menos») se cumple
  **a la letra** por 3 votos contra 1 de 30. Eso no es una preferencia, y
  aquí se dice así.
- Límites de la prueba: cada juez miró sobre todo una de las tres tiras
  ampliadas por lado, no las nueve hojas; el recorte ampliado cae donde hay
  más gente (en Nara, el corro de colegiales), no donde difieren los lados;
  una escena (Nara 13:00) salió idéntica en los dos porque la rama no llegó
  a actuar.

**Lo que los jueces sí vieron, en los DOS lados** — es decir, en lo
publicado:

1. **Los corros de colegiales de Nara van y vienen en un tramo muy corto y
   se tapan unos a otros** junto a un poste (cuatro de las seis escenas de
   Nara; lo nombran los cinco). Es lo que más se ve en Nara, y la rama no lo
   toca: trata a los adultos.
2. **Una persona que «cambia de aspecto de golpe»** al girarse (Nara 8:00:
   de perfil parece una chica con coleta; de frente, alguien con sombrero).
   Lo vieron tres jueces. Hoja: `ciego-calle-nara/nara-0800-quien-se-gira.png`.
   Puede ser dibujo (el perfil y el frente de esa fila no se leen como la
   misma persona) o un fallo al elegir la celda. Sin diagnosticar.
3. En Tokio a las 8:00, un adulto pegado a los niños; en Takayama, un trío
   de adultos que se solapa y oscila sin avanzar; en Nara a las 13:00, una
   pareja lejana dibujada una encima de otra (es D1).

**Qué se hace con la rama.** Sigue una vuelta más, la última, y acotada:
cerrar los dos mecanismos raros que dejó abiertos (§10.2) en un solo punto
de paso, y nada más. Si su escéptico no la da por limpia, se archiva. Y lo
que los jueces vieron en los dos lados se diagnostica antes de tocar nada:
es lo que un jugador ve de verdad en Nara. Nada de eso se publica sin el
panel entero.

### 10.5 Vuelta 13 (2026-12-11): la rama de la calle se archiva, y de dónde sale lo que vieron los jueces

Diez agentes, dos pistas. Resultado entero, los tres parches propuestos y
dos imágenes: `vuelta-13/`.

**La rama de la calle de Nara queda archivada.** Era su última vuelta
(`rc/npc-v13-calle`, `2ad0c55`: lo publicado más la rama de la vuelta 12) y
la regla estaba escrita antes de empezar: si su escéptico no la daba por
limpia, se archivaba. No la dio.

- Lo que sí cerró: los dos mecanismos que dejó abiertos la vuelta 12
  (semillas 760 y 944: 6,0 s y 14,0 s seguidos uno encima de otro) no se
  repiten; toda transición a «de pie» pasa por un solo punto; en el
  navegador, Nara queda en 0 pares ≥ 5 s (lo publicado, 7 y 12 en dos
  tandas) y 0 caminantes que van y vienen (12); contratos intactos
  (trazas byte a byte, plan, rejilla, `checkWorld`).
- El primer escéptico encontró que rompía el contrato 8: un adulto a
  0,896 u de un niño quieto durante ~48 s (Yokohama 14:30, 1 de 2160
  recorridos; lo publicado, 0). Se arregló (0 de 2160 con dos juegos de
  semillas).
- El segundo encontró **otro mecanismo nuevo**, que ni lo publicado ni la
  vuelta 12 tienen: en Takayama, dos caminantes van y vienen en 0,12 plazas
  entre un acorralado de pie y el final de un camino, uno encima del otro,
  **22,2 s seguidos a la vista** con 73 giros rápidos (y 24,6 s encima de
  dos plantados en otra semilla); 13 caminantes de 180 recorridos. Además
  siguen sin cumplirse dos objetivos menores (giros rápidos, +27 sobre la
  referencia; de pie ≥ 20 s, 50 y 29 frente a 45 y 19).
- Van cuatro escépticos seguidos que encuentran, cada uno con sus semillas,
  un mecanismo que el anterior no vio. La máquina de estados gana un caso
  por vuelta y lo que arregla **no lo ve nadie** (§10.4). Se deja de
  invertir ahí. La rama se conserva sin borrar y no se integra.

**De dónde sale lo que los cinco jueces vieron en lo publicado.** Cada
diagnóstico lo reprodujo su autor con los mismos dados que la mirada a
ciegas (121 de 121 fotogramas iguales) y otro agente intentó tumbarlo con
semillas y horas distintas.

| Lo que vieron | Qué es | Qué se hace |
|---|---|---|
| Una persona que «parece otra» al girarse (Nara 8:00) | **Dibujo, no código.** Es una persona plantada de la calle, la fila 2 de la hoja (la chica de instituto), que al «mirar» pasa de frente a perfil; es la misma fila en 2100 fotogramas y no hay ningún relevo. De frente, todas las filas adultas llevan el pelo como una cúpula hasta la altura de los ojos (63–69 % de la cabeza, frente a 48–54 % de perfil), que con 5–8 px de cabeza se lee como un gorro; el perfil nunca pinta el cuello (filas 0, 1, 2 y 4) y el torso es un tercio más estrecho. En la fila 2 se suman el moño (la «copa») y la correa, que solo existe de frente | **Nada sin Rubén.** El parche de la fila 2 se probó: a 40 u cambia 14 píxeles y sigue leyéndose un gorro. Arreglarlo de verdad es redibujar el frente de todas las cabezas: dirección de arte. La hoja, frente y perfil lado a lado: `vuelta-13/hoja-frente-perfil.png` |
| Los corros de colegiales de Nara van y vienen y se tapan | **A propósito, y se ve mal.** Son dos grupos de tres. Uno espera (集合場所) en un tramo de 2,5 u sin camino por el que irse: espera para siempre, y la vida de la espera le hace dar 9 pasos por niño y minuto. En 2,5 u caben justo tres niños, así que **cada paso va hacia un amigo**, y como el camino es paralelo a la vía eso se ve en profundidad: ir y venir y fundirse son el mismo gesto. El otro es una fila que descansa el 61–67 % del tiempo en el extremo de su camino, justo detrás del poste de la valla (uno de cada cinco fotogramas, medio niño tapado) | **Siguiente vuelta.** El parche propuesto (dar pasos solo cuando llevan 5 s quietos) se rechazó: baja de 9 a 6 pasos, no se distingue a ojo y deja sin efecto la guarda «no dar un paso con un adulto pasando». Lo que sí lo quitaría: en un corro sin holgura, ningún paso a lo largo; la vida la ponen el giro, el marcar el paso y el paso a un lado. Lo del poste necesita un dato nuevo del plan: declarado |
| Tokio 8:00: un adulto pegado a los niños | **Escorzo.** Es un plantado a 5,8–6,9 u del corro, seis unidades más cerca de la cámara. El contrato 8 se cumple (mínimo adulto–niño 0,999 u en la escena; 0,952 en 60 semillas) | Nada: no es un defecto |
| Nara 13:00: una pareja dibujada una encima de otra (D1) | **Escorzo de un diseño.** Una pareja que va junta, en fila, a 1,51 u constantes por un camino que apunta casi a la cabina (9°) | Nada. Ponerlos codo con codo sería un cambio de diseño |
| Takayama: un trío que se solapa y «oscila sin avanzar» | **En parte, un fallo.** Lo que parece oscilar es escorzo más parar y arrancar (13 paradas en 45 s por un camino que apunta a la cabina). Pero hay dos superposiciones de verdad, con un mecanismo: alguien se para donde el plan no dejó lado libre para adelantarlo, y el que viene detrás lo atraviesa (hasta 0,04 u). Quien se para ahí no mira si viene alguien (regla 13) | **Siguiente vuelta.** El parche (`comingThrough`: no pararse ahí si alguien llegaría antes de acabar la parada) deja en 0 las parejas de adultos a < 0,4 u durante ≥ 5 s acumulados en la réplica, cabina parada: Takayama 13:00, de 11 a 0 (300 semillas); y con 300 semillas del escéptico, Takayama 12 → 0, Kōyasan 6 → 0, Kanazawa 21 → 0, Nara 8:00 20 → 0, Nara 13:00 11 → 0; Tokio y Nagoya, idénticos. Precio: paradas a la vista, −19 % en Takayama, −16 % en Kōyasan, −3 a −6 % en Nara y Kanazawa; los cruces momentáneos suben un 15–21 %. Su test no ejercía el daño y hay que rehacerlo. A ojo, en la escena de los jueces quita un solape de un segundo; el trío sigue leyéndose amontonado |

De paso salieron tres cosas de lo publicado, las tres pequeñas y sin
tocar:

- Dos niños de grupos distintos pueden quedar a 0,54 u (Ginza, dos
  semillas): uno que dio un paso a un lado no vuelve cuando pasa el otro.
- Una fila que nace junto a un adulto que se está apartando no convierte
  ese apartado en su paso a un lado.
- En los tramos sin lado libre, un caminante atraviesa a un plantado del
  plan: en Takayama es la mitad del tiempo que hay dos adultos a menos de
  0,4 u, y son las dos parejas ≥ 5 s de Tokio a las 8:00.

**Qué sigue.** Una vuelta con las dos cosas que tienen arreglo y test: el
que se para sin mirar atrás, y los corros sin holgura. Cambian lo que se ve
en la calle, así que no se publican sin mirada a ciegas y panel de siete.
El dibujo de las cabezas y los dos escorzos son de Rubén.

### 10.6 Vuelta 14 (2026-12-12): quien se para mira si viene alguien; los corros de Nara se quedan como están

Dos pistas, cada una con su ingeniero y su escéptico, un integrador y un
verificador independiente; después, un remate de la pista que salió limpia
(ingeniero y escéptico, dos revisiones). Resultado entero, los parches y
las tiras de comparación: `vuelta-14/`. **Nada de esto se publica** sin la
mirada a ciegas (§10.7) y el panel de siete.

**Los corros de Nara: la pista no cumplió y se archiva**
(`rc/npc-v14-corros`, `cd0e540`; no se integra). Quitar los pasos «hacia
un amigo» no cambia lo que se ve: los pasos a un lado ocupan su sitio
(7,18 → 8,12 por niño y minuto) y, medido por píxeles, los niños se tapan
igual o más (fracción tapada 0,0465 → 0,0598; peor en 5 de 6 escenas). La
premisa de la vuelta 13 («9 pasos a lo largo por niño y minuto») tampoco se
sostuvo con el plan real del juego (0,96–1,5). El parche traía cinco
mecanismos, dos mutantes vivos y más corros sin nadie moviéndose ≥ 10 s
(Shinsekai, 1 → 6 de 41). Los dos escépticos dijeron «no integrar». El
corro de Nara se queda como está publicado, y declarado.

**La parada: `comingThrough`, limpia.** Un adulto que anda solo no se para
un momento donde el plan no dejó lado libre para adelantarlo si otro adulto
(o una pareja, o un grupo) viene andando por ese mismo camino —por detrás o
de frente— y llegaría hasta él antes de que acabe la parada más larga
posible. Sigue andando y lo reintenta al segundo. Es un método corto en
`StreetLife` y ningún estado nuevo; los niños no cuentan (una fila que
llega a uno parado ya la resuelve `makeWay`).

Parejas de adultos a menos de 0,4 u durante 5 s o más **acumulados** en el
caso, de las dos causas que el arreglo ataca (uno atraviesa a otro parado
que iba en su sentido, o de frente), cabina parada, réplica con el plan
real, 300 casos de 68 s por configuración (semillas 4001–4300):

| Configuración | Lo publicado | Con el arreglo | Paradas a la vista (arreglo / publicado) |
|---|---|---|---|
| Takayama 13:00 | 14 | 0 | 0,821 |
| Kōyasan 13:00 | 5 | 0 | 0,827 |
| Yoshino 13:00 | 5 | 0 | 0,823 |
| Kanazawa 13:00 | 20 | 0 | 0,938 |
| Nara 8:00 | 23 | 0 | 0,950 |
| Nara 13:00 | 10 | 0 | 0,968 |
| Tokio 8:00 | 0 | 0 | 1,000 (idéntico en todo el recuento) |
| Nagoya 8:00 | 0 | 0 | 1,000 (idéntico en todo el recuento) |

El cero se repite con otros seis juegos de semillas de cinco agentes
distintos (1401–1700, 3001–3300, 2401–2520, 8001–8150, 5101–5400,
6101–6400), y también con el tren en marcha a 20 y 40 km/h. El tiempo
total con dos adultos a menos de 0,4 u por esas dos causas baja en
Takayama de 665 s a 10 s (suma de los 300 casos).

**El precio, que no es pequeño y va declarado:**

- **En lo rural se ve pararse a menos gente**: entre un 15 y un 20 % menos
  en Takayama, Kōyasan y Yoshino según el juego de semillas y la forma de
  contar (0,807–0,852 de lo publicado en las réplicas de 300 casos; el
  límite que se fijó era 0,80 y Takayama y Yoshino lo rozan; contando
  paradas a la vista por minuto con 150 semillas, un juez del panel midió
  −20 % en Yoshino), un 3–7 % menos en Kanazawa y Nara. En ciudad con la
  cabina parada, nada; con el tren en marcha y a otras horas, Nagoya
  conserva 0,89–0,90.
- **Una parada puede posponerse mucho**: hasta 38–59 s según la
  configuración y el juego de semillas (300 casos; 37,6 s en Nara 13:00
  con las del segundo escéptico, 59,0 s en Kōyasan con las de los
  ingenieros). En esas mismas configuraciones rurales lo publicado se
  queda en 6–23 s con la cabina parada y en 14–40 s con el tren en marcha;
  en Tokio, que no cambia, ya llegaba a 42–53 s. La guarda cuenta como
  «viene» a cualquiera que ande por ese camino aunque en ese momento esté
  parado o esperando, así que en un camino concurrido hay quien casi no se
  para en todo el caso: caminantes solos 60 s o más seguidos sin pararse
  (el caso dura 68 s), 0 en lo publicado y 16, 21 y 25 en Takayama,
  Kōyasan y Yoshino, de los que están a la vista 16, 2 y 9 (300 casos cada
  una, semillas 7001–7300, medido por el panel). **El compás no cambia**
  —la parada mediana sigue en unos 3,5 s y entre dos paradas del mismo
  caminante pasan unos 13 s—; **lo que crece es la cola**, y hay dos
  formas de contarla que no son la misma. Los caminantes que aparecen en
  cuadro y tienen un tramo de 30 s o más sin parar (no necesariamente todo
  a la vista) pasan del 4–10 % al 18–29 % (150 semillas por pueblo, del
  panel). Contando solo los 30 s enteros a la vista, los casos con algún
  caminante así pasan en Takayama de 0 a 196–223 de 300, en Kōyasan de 0 a
  152–201 y en Yoshino de 0 a 117–160.
- **Los cruces momentáneos suben** un 11–25 % con la cabina parada (un
  35 % en Takayama a 30 km/h): quien antes se paraba ahora se cruza
  andando con el que viene, un instante y no segundos. Con el tren a
  40 km/h en Takayama, los pares de cruce que llegan a 5 s o más
  **acumulados** suben de 2 a 5 de 300 (semillas 7001–7300; ninguno pasa
  de 2,6 s seguidos, según la réplica del juez de rendimiento).
- **Pares que con los mismos dados lo publicado no saca**, pocos y cortos.
  Con la cabina parada: en Nara 13:00 un cruce de 3,4 s seguidos (semilla
  4285), que cuenta en el total de pares ≥ 5 s acumulados de esa
  configuración (13 → 1), y tres de 2,2–2,4 s seguidos en Kōyasan (dos) y
  Yoshino con los juegos de semillas de los dos escépticos. Con el tren a
  20 km/h en Takayama, cuatro con esos mismos juegos, tres de ellos junto
  al camino 1018: una fila de 8,0 s seguidos y tres de 2,4–3,6 s; el total
  de pares ≥ 5 s
  a esa velocidad baja en los tres juegos (37 → 28, 47 → 40, 48 → 40).
- **Lo que ya estaba y se contó como nuevo: el extremo del camino 1018 de
  Takayama.** Con el tren a 40 km/h, un caminante que llega al final del
  camino —a 124 u del centro de la estación y a 2,7 u de la vía, de frente
  a la cabina— se queda girándose encima de un plantado del plan: 6–15 s
  **seguidos** uno dentro de otro en casos de 68 s (10,8–15,2 s con las
  semillas de los ingenieros, 6,4–14,4 s y 10,0–10,6 s con las de los dos
  escépticos, 7,6 y 14,0 s con las del panel), y en pantalla hasta 18,6 s
  si se
  sigue hasta que la cabina lo pasa, de 72 a 9 u del ojo. Los ingenieros
  y los dos escépticos lo contaron como pares nuevos junto al extremo de
  los caminos 1014–1018 (casi todos en el 1018), porque con los mismos
  dados el arreglo lo saca en semillas donde lo publicado no (1–4 casos de
  300 según el juego). **El juez ferroviario
  del panel lo buscó en lo publicado y también está, en el mismo punto**:
  con las 600 semillas en las que se contaron los dos árboles, 6 casos de
  más de 2 s seguidos en lo publicado y 5 en el candidato. En la réplica
  del juez de rendimiento (7001–7300, contando pares ≥ 5 s acumulados) lo
  publicado no tiene ninguno ahí y el candidato uno (semilla 7276). Con
  las semillas de los ingenieros y del primer escéptico nadie contó lo
  publicado. El mecanismo y el sitio son los mismos en los dos árboles: el
  arreglo no lo crea, y si cambia algo su frecuencia, estas muestras no lo
  distinguen. Es una deuda del plan, apuntada para la siguiente vuelta. El
  total de pares ≥ 5 s a 40 km/h baja o se queda igual: de 13 a 7 con las
  semillas de los ingenieros, 9 → 9 con las del primer escéptico, 6 → 5
  con las del segundo (repetido por el panel), y 8 → 7 y 10 → 7 con otras
  dos del panel.
- **A ojo casi no se nota.** El verificador independiente no supo
  distinguir los dos árboles en el encuadre completo. Y en la escena donde
  los jueces de la vuelta 13 vieron el defecto (Takayama 13:00, semilla
  51), lo que se ve en una captura engaña en los dos sentidos; la jueza de
  arte del panel lo midió en el mundo (regla 18): el montón de figuras de
  t = 35–37 s en lo publicado **no** tiene ninguna pareja a menos de
  0,4 u (la más cercana, a 1,11 u: es escorzo), y el grupo de tres o
  cuatro figuras que el árbol enseña junto a la valla en t = 41–45 s es
  una excursión en fila (1,10 u entre figuras), un adulto que se aparta
  1,0 u para dejarla pasar y **un** cruce de frente entre dos adultos
  solos, a menos de 0,4 u durante 0,53 s seguidos (0,01 u de mínimo):
  escorzo más un cruce momentáneo, no una parada atravesada (si ese cruce
  existe también en lo publicado no se midió). En el minuto entero de esa
  escena, muestras con dos adultos a menos de 0,4 u: 38 en lo publicado y
  24 con el arreglo. Pero **ninguna pareja de lo publicado se acerca allí
  a los 5 s acumulados** (la más repetida, 4 muestras de 0,5 s no
  seguidas; y 0 pares de 5 s o más en ninguno de los dos árboles en la
  captura a tamaño de teléfono de la jueza de UX, que no reproduce
  exactamente el encuadre de las ciegas). Lo que los jueces de la vuelta
  13 vieron en esa escena era sobre todo escorzo, y su 5–0 a ciegas
  (§10.7) no prueba por sí solo el arreglo: lo prueban las réplicas de
  300 casos.
- **El único freno es `?npclife=off`**, que apaga toda la vida de la
  calle (con él, candidato y publicado dan 121 de 121 fotogramas
  idénticos), y en una PWA instalada la URL no llega. El arreglo no tiene
  fusible propio; retirarlo es revertir un commit.

**Lo que el remate cerró.** El test de la vuelta 13 no ejercía el daño; el
de la vuelta 14 lo ejercía pero dejaba cuatro términos sin fijar. Ahora
cada término de la guarda tiene un caso sembrado que falla sin él: la
ventana (más allá no cuenta; dentro y lejos, sí), el cuerpo, el sentido
(detrás y de frente), la velocidad del que viene, las parejas y los grupos,
los niños, y que la parada aplazada se reintenta al segundo en vez de
perderse. Mueren 17 mutantes; quedan vivos y declarados dos que no hacen
daño (la ventana exacta de más abajo, y contar a los maestros pero no a los
niños, que solo fija la medida). Un término muerto se quitó (todo maestro de
una excursión ya es `kid`; 0 de 288 trazas cambian). Que los niños no
cuenten se decidió midiendo: contarlos no acerca a nadie a un niño y pierde
2–3 puntos de paradas a la vista en Takayama.

**La ventana exacta, probada y no adoptada.** Sortear la parada y mirar
solo si alguien llegaría durante *esa* parada (y no durante la más larga
posible) recupera paradas —0,86–0,90 de lo publicado en vez de 0,81–0,85—
y con dos juegos de semillas mantiene el cero. La regla de adopción estaba
escrita antes de medir y no la cumple: con las semillas del ingeniero deja
un par nuevo de más de 2 s seguidos y sube los pares de Nara 13:00 de 1 a
3; con las del segundo escéptico **vuelve una pareja ≥ 5 s** en Takayama a
40 km/h y aparecen pares nuevos de hasta 16,6 s seguidos. Se queda la
ventana larga. El parche está en `vuelta-14/` por si alguien lo retoma con
otra regla; no con esta.

**Contratos**, comprobados por cuatro agentes: las trazas sin vida y las de
solo niños son idénticas byte a byte a lo publicado (288 de 288, con el
plan real y con el abierto); con vida y niños cambian 43 de 288, y con
vida sin niños 49, como se espera; el plan (30 campos × 12
configuraciones), la rejilla y `checkWorld` en las cuatro estaciones,
idénticos; `npm test` 1215 de 1215 en 28–30 s; `tsc`,
`build`, los cuatro barridos de `npcSweeps` y `doubleFields`, bien.

**Lo que esta vuelta no toca:** los corros de Nara, el caminante que
atraviesa a un plantado del plan (la otra mitad del tiempo de Takayama),
el poste de la valla, los escorzos y el dibujo de las cabezas.

### 10.7 La mirada a ciegas sobre el arreglo de la parada (2026-12-12)

Catorce escenas sacadas de lo publicado y del árbol del arreglo con **los
mismos dados** (el método del §10.4), nombres neutros X/Y sorteados escena
a escena, y seis jueces que solo ven imágenes, cada uno con su mirada:
vida, defectos, pueblo sosegado, calle japonesa, teléfono y sin contexto.
Las semillas de las escenas se fijaron antes de capturar, no se eligieron
por lo que salía; la única escena elegida a propósito —Takayama 13:00,
semilla 51, donde los jueces de la vuelta 13 vieron el defecto— va aparte
y no cuenta para la regla. La regla estaba escrita en el guion antes de
mirar: el arreglo pasa al panel solo si en lo rural no lo prefieren menos
que a lo publicado, en la ciudad tampoco, ningún juez prefiere lo
publicado por tres escenas netas, los encimados que cuentan no suben y las
paradas que cuentan no bajan del 60 %.

| Grupo | Escenas | Prefieren el arreglo | Prefieren lo publicado | «No veo diferencia» |
|---|---|---|---|---|
| Controles (ciudad; los dos lados idénticos en 121 de 121 fotogramas) | 3 | 0 | 0 | 18 |
| Ciudad que diverge (Kawasaki 8:00) | 1 | 0 | 0 | 6 |
| Rural, semillas fijadas de antemano | 9 | 15 | 2 | 37 |
| La escena conocida (Takayama, semilla 51) | 1 | 5 | 0 | 1 |

- **Se cumplen las cinco condiciones**: pasa al panel.
- **Los controles salen limpios**: en las tres escenas idénticas, 18 de 18
  votos dicen «no veo diferencia»; ningún juez se inventó una preferencia.
- **Donde hay diferencia, es siempre la misma** (salvo en la escena 203,
  más abajo), dicha por los seis sin saber qué lado era cuál: en un lado
  dos personas que andan por el camino
  de la valla van una dentro de otra durante varios segundos, y en el otro
  van separadas. Por escena: Takayama (semilla 202) 4–0, Kōyasan (204)
  4–0, Kanazawa (208) 5–0, Nara 13:00 1–0; cuatro escenas rurales con seis
  «no veo diferencia» (Kōyasan 205, Yoshino 206 y 207, Nara 8:00).
- **Una escena la ganó lo publicado, sin mayoría**: Takayama con el tren
  llegando (203), 2–1 y tres «no veo diferencia», los tres votos con la
  seguridad más baja; en el lado del arreglo un montón de adulto y niños
  tarda más en deshacerse. Los dos lados divergen a los 9 s y ese montón
  es de un adulto con niños, a los que la guarda no mira: lo más probable
  es la tirada de los dados, no el arreglo. Medido después en el mundo por
  el panel, en ese tramo el lado del arreglo tiene menos parejas a menos
  de 0,4 u que el de lo publicado (5 frente a 9); lo que se lee mal es el
  escorzo de tres o cuatro figuras en fila.
- **Los recuentos de los jueces no recogen el precio medido**: contaron
  en lo rural 39 paradas en el lado del arreglo y 29 en el de lo
  publicado, al revés que la medida de 300 casos. Son aproximados y no
  sirven para medirlo (el juez a ciegas del «pueblo sosegado» tampoco
  señaló que en un lado se pare menos gente, pero miraba recortes: no es
  una medida). El precio está en las réplicas de 300 casos; en escenas
  sueltas de 60 s no se distingue del azar de los dados: en dos escenas
  propias, una jueza del panel contó cinco caminantes a la vista 30 s o
  más sin pararse con el arreglo (35,5–43 s) y dos en lo publicado
  (48 s). Encimados contados por los jueces a ciegas: 34 con el arreglo,
  53 en lo publicado; cruces, 30 y 34.

Lo que esta mirada **no** dice, para que nadie lo infle:

- **A simple vista en un teléfono no se nota.** El juez que mira como un
  jugador con el móvil en la mano no distinguió los lados en ninguna
  escena con el encuadre completo; la diferencia aparece en la zona de la
  calle ampliada (entre ×1,4 y ×4,9 según la escena). A 844×390, a los
  110–150 u de la cabina donde ocurre, un adulto mide 9–17 px de lienzo y
  una pareja fundida se lee como una sola persona: quien juega no ve el
  defecto, así que tampoco ve el arreglo. No cambia la impresión general
  del juego.
- **El 5–0 de la escena conocida no prueba el arreglo por sí solo.**
  Medida después en el mundo por el panel, en esa escena ninguna pareja
  llega a 5 s en ninguno de los dos árboles, y los montones que una
  captura enseña son sobre todo escorzo (§10.6).
- Los jueces miraron sobre todo los recortes ampliados (entre 10 y 20 de
  los 30 por escena) y casi nada las series ni las tiras: sus recuentos
  son aproximados. Cada configuración tiene una o dos semillas.
- «Dos figuras fundidas» en un recorte puede ser escorzo (regla 18): lo
  que demuestra el defecto y su arreglo es la réplica, que mide distancias
  en el mundo, no el ojo de los jueces. Lo que la mirada a ciegas añade es
  que nadie prefiere lo publicado.
- Lo que vieron en los **dos** lados y este arreglo no toca: colegiales
  apelotonados, un adulto que atraviesa un grupo de niños (Takayama), un
  trío que va y viene por un tramo corto (Nara 13:00).

Registro entero y dos hojas de la misma escena (Kōyasan 13:00, semilla
204; lo publicado y el arreglo): `vuelta-14/CIEGAS.json` y
`vuelta-14/ciegas-koyasan-*.png`.

### 10.8 El panel, ronda 3 (2026-12-12): siete de siete

Los siete perfiles juzgaron el candidato `3488e35` contra lo publicado
(`bae384b`), cada uno con su encargo, sus semillas y sus comprobaciones.
**Siete ochos, ningún bloqueo.** Con eso y la mirada a ciegas se cumple
la regla de la casa y se publica, bajo el encargo vigente de Rubén;
retirarlo es revertir un commit. Para cinco de los siete la
calle queda «mejor en unas cosas y peor en otras»; para la jueza de arte,
mejor; para la de UX móvil, igual —a tamaño de teléfono no se ve ni el
defecto ni el arreglo—. Acta: `aceptacion-parada-ronda3.md`; votos
completos, `aceptacion-parada-ronda3.json`.

Lo que el panel cambió de este informe está ya en los §10.6 y §10.7: el
caso de Takayama a 40 km/h no es un precio del arreglo sino un defecto del
plan que ya estaba; el «precio que no se ve» decía más de lo que se midió;
el grupo junto a la valla de la escena conocida está ahora medido en el
mundo; y faltaban los pares nuevos con la cabina parada, la cola de
caminantes que no se paran y que el único freno es `?npclife=off`.

Esas correcciones pasaron después por tres lectores de solo lectura contra
las fuentes. De ahí salen el «6–15 s» restituido con sus cuatro fuentes,
el 9 → 9 del primer escéptico a 40 km/h, las dos formas de contar la cola
puestas por separado, los 48 s sin pararse devueltos a lo publicado, y que
el 5–0 de la escena conocida no prueba por sí solo el arreglo. Los cuatro
barridos largos de la calle se relanzaron sobre el candidato y pasan
(`docs/rc/rc-0.2.4/personajes-2d-vuelta14-barridos.json`).

**Qué sigue**, por orden y sin abrir otra máquina de estados:

1. El extremo del camino 1018 de Takayama: un caminante que llega al final
   se queda girándose sobre un plantado del plan, hasta 15 s seguidos uno
   dentro de otro —casi 19 s en pantalla— con el tren entrando a 40 km/h.
   Está en lo publicado. Una regla de una línea y
   su test sembrado.
2. Si Rubén ve la calle de pueblo «demasiado continua»: no contar como
   «viene» a quien no avanza (parado, esperando o esperando para cruzar),
   medido contra la réplica con la regla escrita antes; o dejar lado libre
   en el plan donde el camino lo permita. No la ventana exacta, que ya
   falló su regla.
3. El cruce de frente de dos adultos que siguen andando por un carril sin
   lado libre (medio segundo uno dentro de otro): la guarda solo mira a
   quien se para.

### 10.9 Vuelta 15 (2026-12-12): el extremo del camino 1018 — tres intentos, ninguno integrado

Era el punto 1 de «qué sigue». **No se integra nada y producción sigue en
`f724d6c`.** Acta entera, cifras, parches y hojas de comparación:
`vuelta-15/`. Esta sección y el acta pasaron por tres lectores de solo
lectura contra las fuentes.

**La causa**, trazada: una fila de colegiales que viene de frente y giró
hace menos de `SCHOOL.turnAgain` no vuelve a girar y se queda delante; la
rama «still» de `noRoom` gira al caminante hacia su final y el final lo
devuelve.

**Dónde está**: el camino 1018 queda entre Kanazawa y Takayama. Su extremo
está a 75 u de la cabina parada en Kanazawa y a unas 129 u del centro de
Takayama (los «124 u del centro de la estación» de §10.7). Las réplicas de
node que lo llamaban «Takayama 13:00 a 40 km/h» pasan por él camino de
Takayama; en el juego se ve, a 60–75 u, llegando a Kanazawa.

**Los tres intentos** hacían girar a la fila ante un caminante encerrado:

- `rc/npc-v15-extremo` (`59b8dd8`): falló con semillas nuevas por un
  retoque añadido a `comingThrough` (`a7bb867`: paradas vistas en Kōyasan a
  0,976 de las publicadas, y un vaivén nuevo de 5,8 s en Kamakura).
- `rc/npc-v15b` (`1f57099`), la misma regla sin ese retoque: **cumplió su
  regla en tasas** con semillas nunca usadas —el caso del 1018 a 40 km/h,
  8 y 1 casos de 300 → 0 y 0; episodios de atasco a la vista ≥ 2 s
  seguidos, cuatro barridos de 8.640 casos, 234 → 78; los de más de 5 s,
  42 → 6; un episodio nuevo por cien perdidos— y **falló la mirada a
  ciegas**.
- `rc/npc-v15c` (`a8f3952`), una condición más para quitarle a la anterior
  su efecto secundario (32 s en que la fila no puede ni girar ni reposar):
  falló su propia regla (episodios de más de 5 s, 3 → 6 con un juego) y se
  descartó como estaba escrito antes de medir.

**La mirada a ciegas** sobre `rc/npc-v15b`, dos veces. La primera tenía 14
escenas —doce con semillas sin elegir y dos buscadas con un criterio de
defecto que encontró otra cosa— y la regla solo actuaba en una: no decidía
nada. Para la segunda se buscaron las escenas por el hecho —un árbol
instrumentado y cargas del juego hasta dar con ocho llegadas a Kanazawa
donde el giro forzado ocurre a la vista— más tres controles sin giro. Seis
jueces, regla fijada antes de mirar:

| | Candidato | Publicado | «Igual» |
|---|---|---|---|
| Votos en las ocho escenas | 8 | 28 | 12 |
| Escenas ganadas | 2 | 5 | 1 empate |
| Encimados + clavados contados | 113 | 81 | |
| Filas raras contadas | 45 | 21 | |
| Controles | 0 | 0 | 18 de 18 |

Cinco de los seis jueces prefieren lo publicado por tres escenas netas o
más. La razón que más se repite en las escenas que ganó lo publicado: en
el candidato la fila, tras girar, echa a andar hacia los adultos que venían
detrás y acaba metida entre ellos; en lo publicado espera junto al poste.
Tres jueces dicen además, en general, que el defecto sale en los dos lados
y cambia de escena a escena. A tamaño de teléfono, casi ninguna diferencia
(un juez, que a ese tamaño vio una escena).

Medido en el mundo con los volcados de esas mismas escenas, el candidato
tiene **menos** gente encimada (dos adultos a < 0,4 u: 57,5 → 35,5 s de
par; adulto y niño bajo `kidRoom`: 119 → 87,5) y entre un 2 y un 7 % más,
según el radio, de tiempo de adultos a menos de 1,5 u de un niño. Las
métricas de encimado no ven una fila andando entre adultos; el ojo sí.

**Lo que queda**: el defecto sigue declarado en lo publicado. En lo
publicado, cuatro de los seis jueces anotaron al caminante que va y viene
en seis de las ocho escenas: se ve. Lo que se juzgó peor es esta forma de
hacer girar a la fila; que la salida sea tocar al caminante y dejar a la
fila esperando es una hipótesis que nadie ha probado. Quien vuelva mira
primero a ciegas con escenas buscadas por el hecho; las rondas de medida
van después.
