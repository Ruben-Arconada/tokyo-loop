# Panel de aceptación, ronda 3 — quien se para mira si viene alguien

Fecha: 2026-12-12. Los siete perfiles, una sola pregunta: el arreglo de la
parada de la vuelta 14 (`StreetLife.comingThrough`, §10.6 y §10.7 de
`informe-personajes-2d.md`), **¿cómo queda la calle para quien juega, dice
la verdad lo que se cuenta —el arreglo y su precio—, se publica?**
Candidato `3488e35` (código `f790738`: lo publicado más +27/−1 líneas en
`src/game/streetLife.ts` y cuatro tests; la punta solo añade documentación)
en un servidor y lo publicado (`bae384b`) en otro, más los dos builds de
producción. Cada uno con su encargo, sus semillas y sus comprobaciones.
Votos completos: `aceptacion-parada-ronda3.json`.

No es una ronda gráfica: nadie juzga si el juego se ve mejor. Ningún texto
afirma «×4» ni «×3».

| | Nota | ¿Cómo queda la calle? | Bloqueos |
|---|---|---|---|
| Aiko Tanabe — dirección creativa | 8 | mejor en unas cosas y peor en otras | ninguno |
| Marco Ferretti — rendimiento | 8 | mejor en unas cosas y peor en otras | ninguno |
| Yui Sakamoto — arte | 8 | mejor | ninguno |
| Diego Reyes — sonido y ritmo | 8 | mejor en unas cosas y peor en otras | ninguno |
| Haruto Endo — rigor ferroviario | 8 | mejor en unas cosas y peor en otras | ninguno |
| Lena Vogt — UX, idiomas, accesibilidad | 8 | igual (a tamaño de teléfono no se ve) | ninguno |
| Sam Okafor — producción | 8 | mejor en unas cosas y peor en otras | ninguno |

**Siete de siete.** Con la mirada a ciegas del §10.7 se cumple la regla de
la casa (lo que cambia lo que ve el ojo no sale sin las dos cosas) y se
publica bajo el encargo vigente de Rubén. Retirarlo es revertir un commit.

## Lo que comprobó cada uno

- **Aiko.** Tres escenas propias de 60 s (semillas 7311–7313) en los dos
  árboles. Paradas de adultos a la vista en 60 s, publicado / candidato:
  9 / 8 en Takayama, 33 / 29 en Nara a las 8:00, 25 / 27 en Kōyasan con el
  tren llegando; las personas distintas que se paran son las mismas en
  número (3, 7 y 9). Un par de adultos encimados 6,0 s acumulados en lo
  publicado, ninguno en el candidato. Caminantes a la vista 30 s o más
  seguidos sin pararse, en dos de esas escenas: 2 + 0 en lo publicado
  (48 s), 3 + 2 en el candidato (35,5–43 s). El pueblo sigue leyéndose
  sosegado; en una escena de 60 s el precio no se distingue del azar de
  los dados.
- **Marco.** El diff entero y sus casos límite por lectura. Réplica propia,
  semillas 7001–7300, 300 casos por configuración: pares de adultos a menos
  de 0,4 u durante 5 s o más **acumulados**, Takayama 10 → 0, Kōyasan
  13 → 0, Yoshino 7 → 0 y Nara 8:00 16 → 2 (los catorce de parada
  desaparecen; los dos que quedan son contra plantados del plan y ya
  estaban). Paradas a la vista 0,816 / 0,834 / 0,821 / 0,940 de lo
  publicado. Coste: como mucho 0,95 llamadas por segundo y 0,64
  iteraciones por fotograma de media (recuentos, no milisegundos). Trazas
  de búferes idénticas a lo publicado con la vida apagada y con solo niños
  (0 distintas de 288, plan real y abierto). Mueren 8 de 9 mutantes; el
  que queda es casi seguro equivalente. `tsc` y `npm test` 1215/1215
  (30,6 s de runner con la carga de la máquina entre 7 y 20);
  `streetOverlap` 30 veces de 30.
- **Yui.** Con los mismos dados, donde el cambio no debe notarse no cambia
  ni un píxel: Tokio a las 13:00, 121 de 121 fotogramas idénticos byte a
  byte; Takayama con `npclife` y `kids` apagados, 121 de 121 en dos de
  tres cargas (la primera, ruido de carga). Donde cambia (Takayama,
  semilla 51), solo en la franja de la calle junto a la valla. Midió en el
  mundo los dos grupos que una captura enseña juntos: el de lo publicado
  (t = 35–37 s) no tiene ninguna pareja a menos de 0,4 u; el del candidato
  (t = 41–45 s) es una excursión en fila, un adulto que se aparta y un
  cruce de frente de 0,53 s. En la escena de la llegada (semilla 203) el
  candidato tiene menos parejas a menos de 0,4 u que lo publicado
  (5 frente a 9).
- **Diego.** El sonido no lee el estado de la gente de la calle; `src/audio`
  y los datos de jingles y melodías no cambian; 131 de 131 tests de audio.
  El ritmo, con 150 semillas por pueblo y la cabina parada: la parada
  mediana sigue en unos 3,5 s y entre dos paradas pasan unos 13 s; hay un
  16–17 % menos de paradas por caminante y minuto, y la cola crece
  —caminantes que aparecen en cuadro con un tramo de 30 s o más sin parar:
  del 4–10 % al 18–29 %—. Tokio, idéntico byte a byte. No escuchó nada:
  ningún proceso podía sonar.
- **Haruto.** Colegiales y ciudad parada no cambian: la distancia mínima
  adulto–niño es 0,921 u en los dos árboles y nadie aparece ni se va a la
  vista (2160 recorridos por árbol); las trazas de solo niños, idénticas.
  El andén, por lectura: `Passengers.ts` no tiene diff. Localizó el «caso
  feo» de 40 km/h: el extremo del camino 1018 de Takayama, a 124 u del
  centro de la estación y a 2,7 u de la vía, donde un caminante se queda
  girándose sobre un plantado del plan. **Lo buscó en lo publicado y
  también está**, en el mismo punto y con una frecuencia parecida (6 casos
  en 600 semillas; el candidato, 5).
- **Lena.** A 844×390 con DSF 3, la maquetación es idéntica a lo publicado
  rectángulo a rectángulo en cuatro pantallas y tres idiomas, y la versión
  sale en inicio, pausa y «Acerca de». Midió también el tamaño de las
  figuras: a 844×390, a los 110–150 u donde ocurre el defecto, un adulto
  mide 9–17 px de lienzo (a 667×375, mediana de 18 px). Una pareja fundida
  se lee como una sola persona, así que ni el defecto ni el arreglo se ven
  jugando. En la escena conocida (semilla
  51) ninguno de los dos árboles tiene un par de 5 s o más; en su otra
  escena (Kōyasan) lo publicado sí y el candidato no. Con `?npclife=off`,
  candidato y publicado dan 121 de 121 fotogramas idénticos en dos
  escenas.
- **Sam.** Las cifras de los documentos contra sus registros (trece
  entradas) y una réplica propia (semillas 7001–7300). Solo parejas
  encimadas por una parada: Takayama 10 → 0, Kōyasan 13 → 0, Kanazawa
  16 → 0, Nara 8:00 14 → 0; Tokio idéntico. Sus mutantes propios mueren
  todos (dice nueve y nombra ocho). La actualización del service worker de
  lo publicado al candidato, navegando de verdad: crea la caché nueva,
  borra la vieja, **no toca** dos cachés ajenas creadas a propósito en el
  mismo origen, y abre sin red. Publicar es un fast-forward; la versión
  sigue en 0.2.4; ningún fichero del registro lleva rutas ni datos
  personales.

## Lo que pidieron corregir, y qué se hizo

| Quién | Qué | Qué se hizo |
|---|---|---|
| Aiko | «El precio medido no se ve» (§10.7) concluye más de lo que prueban unos recuentos aproximados | Reescrito: los recuentos de los jueces no recogen el precio; el precio está en la medida de 300 casos y en escenas sueltas de 60 s no se distingue del azar |
| Aiko | La viñeta de la escena 203 insinuaba que la perdió el arreglo | Reescrito: los dados divergen a los 9 s y el montón es de un adulto con niños, a los que la guarda no mira; se añade la medida en el mundo de Yui. «Siempre la misma», salvo esa escena |
| Haruto | El caso de 40 km/h se contaba como «pares nuevos»; es un defecto del plan que ya está en lo publicado | Sacado de la lista del precio a una viñeta propia en el §10.6, y reescrito en SISTEMAS §23.1 y en la regla 19 de AGENTS |
| Haruto | La regla 19 callaba que Nagoya en marcha pierde un 10 % de paradas a la vista | Añadido |
| Marco | No se decía que la guarda cuenta como «viene» a quien anda por ese camino aunque esté parado o esperando | Añadido en la regla 19 y en el §10.6, con sus caminantes de un minuto sin pararse |
| Marco | Faltaba la subida de los pares de cruce que llegan a 5 s acumulados a 40 km/h (2 → 5) | Añadido al §10.6 |
| Marco | Relanzar los barridos largos (regla 12: se tocó `StreetLife`) | Relanzados sobre el candidato, código de salida 0; cifras en `docs/rc/rc-0.2.4/personajes-2d-vuelta14-barridos.json` |
| Diego | El precio rítmico no baja la mediana: alarga la cola; y en Yoshino midió −20 % | Añadido al §10.6 y a SISTEMAS; el rango pasa a «15–20 %» |
| Yui | El grupo junto a la valla de la escena conocida no estaba medido en el mundo | El §10.6 lleva ahora su medida, y la del grupo de lo publicado |
| Sam | No se nombraban los pares nuevos con la cabina parada | Añadidos (Nara 13:00, dos en Kōyasan y uno en Yoshino) |
| Sam | «38–59 s» y «6–15 s seguidos» sin fuente | Las dos la tienen y ahora se citan: 37,6 s en Nara 13:00 (segundo escéptico) y 6,4 s (primer escéptico). El rango de lo publicado solo valía en lo rural con la cabina parada, y ahora lo dice |
| Sam | «Ampliada ×3»: los recortes van de ×1,4 a ×4,9 | Corregido |
| Sam | «Con vida cambian 43 de 288» | «Con vida y niños 43, con vida sin niños 49» |
| Lena | El único freno es `?npclife=off` y en una PWA instalada la URL no llega | Declarado en el §10.6, en SISTEMAS §23.1 y en la regla 19 |

Estas correcciones pasaron después por tres lectores de solo lectura que
las contrastaron con los votos y con los registros de la vuelta. Pidieron,
y se hizo: restituir el «6–15 s» (se había estrechado a «7–15 s» por no
encontrar su fuente); decir que el total de pares a 40 km/h no siempre
baja (9 → 9 con un juego de semillas); devolver a lo publicado los dos
caminantes de 48 s; separar las dos formas de contar la cola; decir que en
la escena conocida ningún árbol tiene un par de 5 s, así que su 5–0 a
ciegas no prueba por sí solo el arreglo; y quitar de «Para Rubén» una
frase que decía más de lo medido.

Nada de esto toca `src/` ni `test/`: lo que se publica es el código que
juzgó el panel más estas correcciones de documentos.

## Lo que queda dicho y sin hacer

- **Nada medido en un teléfono real.** Todo es réplica en node y Chrome
  headless emulando el formato; el coste se da en recuentos, no en
  milisegundos. A tamaño de teléfono el arreglo no se ve.
- **El extremo del camino 1018 de Takayama** (un caminante girándose sobre
  un plantado del plan, hasta 15 s seguidos uno dentro de otro y casi 19 s
  en pantalla con el tren entrando a 40 km/h): ya está en lo publicado;
  primera tarea de la siguiente vuelta, con una regla de una línea y su
  test.
- **La cola de caminantes que no se paran** en lo rural. Si el pueblo se ve
  «demasiado continuo» solo lo puede decir Rubén jugando; la salida
  apuntada es no contar como «viene» a quien no avanza, o dejar lado libre
  en el plan. El ritmo solo se midió en Takayama, Kōyasan y Yoshino con la
  cabina parada.
- **El cruce de frente** de dos adultos que siguen andando por un carril
  sin lado libre (medio segundo uno dentro de otro): la guarda solo mira a
  quien se para. Los cruces de la semilla 7276 a 40 km/h no los ha juzgado
  nadie a ojo.
- En la escena de la llegada a Takayama (semilla 203), tres o cuatro
  figuras en fila se leen como un bulto a tamaño de teléfono: es
  separación en pantalla, no en el mundo.
- Colegiales apelotonados y un adulto que atraviesa un grupo de niños:
  siguen como en lo publicado.
- El arreglo no tiene fusible propio. Un interruptor de tester sería la
  vía para un freno en el teléfono; no se ha hecho.
- **Service worker**: el panel probó instalación, arranque sin red y
  actualización navegando de verdad; no la conexión colgada ni la
  actualización interrumpida, ni nada en un iPhone. La plantilla del
  worker no cambia en esta entrega y sus cinco casos siguen en `npm test`.
- Un mutante de Marco sobrevive (contar a quien está a menos de un cuerpo
  por delante); esa distancia ya la tapa `stopRoom`: casi seguro
  equivalente.
- Con siete personas cargando la máquina, `npm test` tardó entre 74 y
  274 s; con menos carga (7–20), 30,6 s de runner.
- Nagoya a las 8:00 no la volvió a medir nadie del panel; sale idéntica en
  las tablas de los ingenieros.
- Si alguien retoma la ventana exacta, antes hay que reescribir su regla
  de adopción para que compare recuentos y no pares concretos.

## Para Rubén

Es una corrección pequeña y limpia, no una mejora que vayas a notar
jugando. En los caminos de los pueblos ya no se ve a alguien pararse
delante del que viene y quedarse los dos uno dentro de otro durante
segundos: quien iba a pararse sigue andando. En el móvil, a tamaño normal,
no lo verás; ampliando la calle, sí
(`vuelta-14/ciegas-koyasan-*.png` enseña la misma escena antes y después).

El precio: en los pueblos se para alrededor de un 17 % menos de gente (en
Nagoya, con el tren en marcha o a otras horas, un 10 % menos). Uno de cada
cuatro o cinco paseantes de pueblo que aparecen en cuadro tiene un tramo
de 30 s o más sin detenerse, cuando antes era uno de cada diez a veinte.
Y hay algo más de cruces de medio segundo entre dos que andan. No tiene
interruptor propio: desde el móvil no se puede apagar solo esto; si no te
gusta, se retira revirtiendo el commit.

Lo que no arregla y ya tenías en el móvil: al llegar a Takayama a 40 km/h,
a veces un paseante se atasca al final de un camino junto a la vía, encima
de otro: hasta unos 15 s uno dentro de otro y casi 20 s a la vista
mientras la cabina se acerca. Va el primero en la siguiente vuelta. Los
corros de colegiales de Nara siguen como estaban.

Lo que solo tú puedes comprobar: que en «Acerca de» salga el commit de
esta publicación (abre el juego una vez con conexión para que se
actualice; el commit va en el aviso que te llega al móvil). Si quieres
mirarlo: Pausa → elegir estación → Takayama; en Atmósfera, hora 13:00;
quédate parado en el andén y mira el camino que corre junto a la valla, a
la izquierda de la vía y hacia el fondo, ampliando con dos dedos. La gente de la calle no
está sembrada: en un minuto puede que no veas ni el defecto ni su
ausencia. Si sigues viendo gente que se para un momento, está bien; si la
calle te parece una cinta transportadora, dínoslo.
