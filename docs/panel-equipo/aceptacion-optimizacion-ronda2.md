# Panel de aceptación, ronda 2 — optimización sin cambio visible

Fecha: 2026-12-11. Los siete perfiles, una sola pregunta: el árbol que lleva
dentro la pista del plan y la de los picos (vueltas 10–12, §10 de
`informe-personajes-2d.md`), **¿cambia algo para el jugador, dice la verdad
lo que se cuenta, se publica?** Candidato `9dd221a` (código `9c7923e`; la
punta solo añade documentación) en un servidor y lo publicado (`3738bf0`) en
otro, más los dos builds de producción. Cada uno con su encargo y sus
propias comprobaciones. Votos completos: `aceptacion-optimizacion-ronda2.json`.

No es una ronda gráfica: nadie juzga si el juego se ve mejor. Ningún texto
afirma «×4» ni «×3».

| | Nota | ¿Cambia algo para el jugador? | Bloqueos |
|---|---|---|---|
| Aiko Tanabe — dirección creativa | 9 | no | ninguno |
| Marco Ferretti — rendimiento | 8 | no | ninguno |
| Yui Sakamoto — arte | 8 | no | ninguno |
| Diego Reyes — sonido | 8 | no (leído, no escuchado) | ninguno |
| Haruto Endo — rigor ferroviario | 8 | no | ninguno |
| Lena Vogt — UX, idiomas, accesibilidad | 8 | solo la etiqueta de commit en «Acerca de» | ninguno |
| Sam Okafor — producción | 8 | solo la etiqueta de commit | ninguno |

**Siete de siete. Se publica.**

## Lo que comprobó cada uno

- **Aiko.** El mismo guion con el reloj corriendo en los dos árboles: 11
  escenas × 26 muestras (arranque de Tokio en cabina, andén y exterior;
  llegada a Nagoya a las 8:00; Takayama a las 13:00; Dōtonbori a las 22:00;
  el primer túnel; el anochecer). Reloj, fase del día, las tres luces
  —incluida la rampa del faro de 0 a 260—, niebla, túnel, estado del tren y
  HUD: 286 de 286 iguales. La gente, que no se siembra, tiene el mismo
  carácter: en Nagoya, con 11 + 11 cargas, andan 20,6 de media en el
  candidato y 19,8 en lo publicado, con los rangos solapados.
- **Marco.** El diff de código entero, atacado campo a campo: ningún campo de
  `doubleFields` es un accessor ni nace `undefined`; el objeto del HUD no se
  guarda en ningún sitio; el reloj y el timecode de la cámara de andén
  coinciden con la hora del juego en 440 de 440 casos límite (cámara abierta
  a mitad de minuto, saltos de hora, pausa, medianoche); las etiquetas de la
  palanca son las mismas. Trazas de búferes idénticas byte a byte en las
  tres opciones; `ObstacleGrid.asked` queda en `null` con `?street=off`
  (lo publicado retenía la rejilla). La tormenta de Nagoya baja de verdad;
  con su recuento, de 70 y 69 a 10 y 13 líneas.
- **Yui.** Con `Math.random` sembrado igual en los dos árboles, **52 de 52
  imágenes idénticas píxel a píxel**: 22 poses fijas y 30 fotogramas de tres
  series en marcha —mediodía en Tokio y Nara, anochecer, noche en Dōtonbori,
  el túnel y su boca, ventisca a las 22:00, lluvia—, con la gente quitada y
  con la gente puesta. Sin sembrar, la diferencia contra lo publicado es del
  tamaño de la de lo publicado contra sí mismo.
- **Diego.** El audio cambia en una llamada del constructor de
  `AudioEngine`, sobre un campo plano y antes de que exista ningún nodo de
  sonido. Jingles, melodías y avisos, idénticos. 136 de 136 tests de audio.
  No escuchó nada: ningún proceso podía sonar.
- **Haruto.** Una conducción con la física real y los mismos mandos en los
  dos árboles: Tokio, Yokohama, Susukino (puertas cerradas a mitad de
  embarque: se quedan 58 en el andén) y Nishiki. **11 480 fotogramas sin una
  sola diferencia** en velocidad, palanca, estaciones y códigos JL, horario,
  a bordo, barra del tramo, botón de puertas, reloj, nota y puntos. Las 14
  muescas dicen lo mismo. Colegiales a las 8:30 y no a las 20:00 ni a las
  22:00; el empleado de andén, en su sitio.
- **Lena.** A tamaño de teléfono (844×390 y 667×375) con el bucle real: el
  reloj avanza minuto a minuto sin saltarse ninguno; la hora de la cámara de
  andén sale en el acto al abrirla, al reabrirla, tras un salto grande de
  hora y tras uno que cae en el mismo minuto; cambio de idioma en marcha,
  pausa y página oculta, bien. Sin claves de almacenamiento ni textos
  nuevos; `gfxFlags.ts` no cambia.
- **Sam.** Diez cifras de los documentos contra sus registros: siete exactas
  y tres «en parte» (redondeos y una base mal nombrada; ninguna inventada).
  La actualización del service worker de lo publicado al candidato,
  navegando de verdad: crea `tokyo-loop-1ecc8d2d`, borra
  `tokyo-loop-1330ffb5` y **no toca** dos cachés ajenas creadas a propósito
  en el mismo origen; sin red, el candidato abre desde la caché. Publicar es
  un fast-forward; la versión sigue en 0.2.4; la rama de Nara no está en el
  árbol.

## Lo que pidieron corregir, y qué se hizo

| Quién | Qué | Qué se hizo |
|---|---|---|
| Aiko | El informe no decía en llano que la entrega no se ve ni se oye, y «Arreglado» en la fila de los picos se podía leer como «irá más fluido en el iPhone» | Párrafo nuevo al principio del §10 y fila reescrita: «quitada la tormenta, no los picos» |
| Sam | La tabla de deudas callaba D12, D16–D19, el coste de fondo y la prueba en iPhone | Filas añadidas, todas «sin tocar» salvo el test de D16 |
| Sam | «~28 s» de batería era el mejor caso de un rango | «28–32 s en reposo» en el informe, SISTEMAS y AGENTS |
| Sam | «226 de 288 trazas divergen de lo publicado»: la base era `029219f` | Corregido |
| Sam | Faltaban las cifras del verificador en Nara a las 13:00 y Tokio a las 8:00 | Añadidas al §10.2 |
| Marco | La cifra de desoptimizaciones no dice qué cuenta | Dicho, con su recuento al lado |
| Haruto | El test «llegando, como mucho medio paso» falla por azar (le falló 1 vez dentro de `npm test`) y el despliegue ejecuta la batería antes de construir | Medido: 1 fallo de 200. Sembrado: 0 de 200, y sigue fallando si se quita el medio paso |

Nada de esto toca `src/`: lo que se publica es el código que juzgó el panel
más estas correcciones de documentos y de un test.

## Lo que queda dicho y sin hacer

- **Nada medido en un iPhone, y nada escuchado.** Lo de V8 es de Chrome;
  JavaScriptCore puede no tener ese tropiezo, o tener otro.
- Un resto de la tormenta: un bailout «not a Smi» por recorrido en la
  llegada a Nagoya (Marco).
- `f.bustle = ctx.bustle` escribe `undefined` si un llamador no pasa el
  bullicio; el juego siempre lo pasa (Marco).
- El test de `doubleFields` usa funciones internas de V8: si una versión
  futura de node cambiara cómo guarda los campos, fallaría el test y el
  despliegue se pararía antes de construir — no publicaría nada roto (Marco).
- En español el HUD dice «Tokyo» (Lena; ya estaba, no es de esta entrega).
- Nara sigue como estaba publicada; su rama se decide aparte, con una
  mirada a ciegas (§10.2 del informe).

## Para Rubén

Esta entrega no la vas a ver ni a oír, y eso es lo que tenía que pasar. Por
dentro, Chrome y Android dejan de tropezar la primera vez que llega el
anochecer, el primer túnel, la primera parada y la entrada a una ciudad; el
juego no va más rápido de media. Lo que solo tú puedes comprobar: que en
«Acerca de» salga el commit nuevo, que el primer túnel y un jingle suenen
como siempre, y si en tu iPhone se nota algo.
