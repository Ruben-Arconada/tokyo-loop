# ジャパンループ Japan Loop

Conduce el JL 301 por un Japón en miniatura ambientado en los años 80. La línea recorre las 47 prefecturas, desde las vías elevadas de Tokio hasta el bosque de Ginzan Onsen. Cada estación tiene una melodía original y un sello para tu pasaporte.

[Japan Loop · Web y PWA](https://ruben-arconada.github.io/tokyo-loop/)

> **Aviso**: Japan Loop es un juego independiente con mundo y melodías originales; no afiliado a ninguna compañía ferroviaria. Las estaciones son alegorías de lugares reales de Japón usados como topónimos; la numeración de línea ("JL"), la señalética, el material rodante y todas las melodías son creaciones originales del juego.

## Tu primera partida

Entra con **Subir a la cabina** y mueve la palanca hacia arriba para salir de Nagoya. Si eliges **Sí, guíame**, el maquinista te ayudará a localizar la marca de parada y a leer la velocidad. En **Completa**, la guía también recomienda qué freno aplicar.

Al detenerte, toca **Puertas** o pulsa **D**. El maquinista opera las puertas con el guante izquierdo. La seta roja entre los relojes activa el freno de emergencia, igual que la barra espaciadora. Espera a que los viajeros terminen de bajar y subir y aparezca **Cerrar**. Si pulsas **Forzar**, algunos pueden quedarse sin bajar o subir. Puedes recuperar las indicaciones en **Pausa → Activar guía**.

Cada estación tiene un sello. El **Pasaporte** se abre desde la portada o desde Pausa y recuerda tu mejor parada en cada andén. Si sales de Nagoya y haces todas las paradas en orden, conseguirás tres logros en el mismo viaje.

| Paradas seguidas | Destino |
|---|---|
| 3 | JL04 · Nishiki |
| 5 | JL06 · Koyasan |
| 10 | JL11 · Gokayama |

Pasar de largo una estación interrumpe el servicio. Los sellos y los logros ya obtenidos se quedan en este dispositivo si el navegador permite guardar datos. Puedes arrancar otro servicio desde Nagoya.

### El paisaje de cada estación

JL01 sigue siendo la terminal de salida. Los primeros sellos se consiguen en Himeji, Susukino y Nishiki. La ruta imaginaria tiene una estación por prefectura. El pasaporte mantiene los sellos de los destinos que siguen en la línea. Guarda los demás como recuerdos y deja libres las casillas de los lugares que aún no has visitado.

| Parada | Nombre | Vista al llegar |
|---|---|---|
| JL01 | Nagoya | Terminal de ladrillo entre oficinas |
| JL02 | Himeji | Fachadas claras y calles bajas al pie de las torres |
| JL17 | Tokyo | El tramo de rascacielos más denso del anillo |
| JL21 | Beppu | Luces de ciudad al salir del túnel de Dotonbori |
| JL25 | Chiba | El puente de la bahía y la torre roja |
| JL27 | Kurashiki | Edificios bajos a orillas del mar |
| JL28 | Kamakura | La playa abierta a la izquierda de la cabina |
| JL29 | Niigata | Regreso a las torres junto a la bahía |
| JL32 | Utsunomiya | Los bambús se inclinan sobre la vía al salir de Mito |
| JL35 | Ginzan Onsen | Faroles a la derecha y grillos en las noches de verano desde Aizu |
| JL47 | Kagoshima | Fin del recorrido antes de volver a Nagoya |

En el código, `id` identifica el lugar físico del escenario y `placeId` la ciudad que se muestra al jugador. En las capturas de desarrollo se puede usar `JL17` o `place:Tokyo` para la ciudad actual. Las claves antiguas siguen resolviendo las mismas cámaras.

## Ajustes de conducción

En vertical, la vista **Amplia** acerca los mandos entre sí para que veas los dos guantes y los relojes mientras conduces. En horizontal muestra el pupitre completo cuando cabe. Arrastra hacia abajo sobre el parabrisas para mirar los mandos y el regazo del maquinista. **Toca dos veces** en una zona libre de la vista para volver a mirar la vía. Puedes elegir **Clásica** en **Pausa → Vista de cabina**. Se conserva la elección guardada.

En **Pausa → Balanceo del tren** elige Normal, Suave o Ninguno. Suave reduce el movimiento a la mitad. Si el dispositivo pide reducir el movimiento, el juego empieza en Ninguno hasta que elijas otra opción. Cada coche responde a las curvas y a las irregularidades del trazado. La cabina cabecea al acelerar y al frenar. El ajuste conserva las distancias de frenada, la puntuación y el horario.

En **Pausa → Luz de lectura** elige **Estable** o **Parpadeo y zumbido**. En marcha, al pasar por algunas juntas, baja un instante la luz sobre los interruptores de la izquierda y se oye un zumbido suave. Los instrumentos y el visor mantienen su iluminación. Si el dispositivo pide reducir el movimiento, la luz empieza en Estable. Puedes cambiarla por separado del balanceo y se guarda tu elección.

En **Pausa → Vibración** puedes desactivar los pulsos de la vía, palanca y puertas sin silenciar el sonido. Solo aparece en entornos con una API compatible. En Safari de iPhone, incluido el acceso de la pantalla de inicio, se mantienen el sonido y el balanceo. La [app de prueba para iOS](ios/README.md) incorpora la respuesta táctil nativa para hardware compatible.

El sonido y los pulsos siguen los dos ejes del primer bogie al cruzar juntas espaciadas unas 25 unidades en el circuito. El bogie trasero del primer coche añade un segundo par de golpes amortiguados. La suspensión se integra a 60 Hz por separado en los tres coches. El movimiento del asiento desplaza la vista respecto al pupitre. Puedes reducirlo o desactivarlo en Pausa. Para comparar con la cámara rígida, `?ride=off` desactiva el movimiento visual durante esa visita y conserva la preferencia guardada.

Toca el reloj para abrir **Atmósfera**. La conducción y la puntualidad se detienen mientras eliges hora, estación del año o clima. Desde Pausa, «Listo» vuelve a Pausa. **Fijar hora** conserva la luz elegida entre partidas. La meteorología sigue su propio ritmo. El ciclo «Viaje» dura 26 min 40 s, el clásico 8 min y el rápido 2 min.

El horario contempla la pendiente en suelo mojado o nevado y deja completar los embarques largos. Al cambiar el clima en marcha, el nuevo agarre y el horario de conducción se aplican juntos en el siguiente tramo. La indicación de cabina muestra el agarre que realmente tiene el tren.

El aviso de adherencia muestra la instrucción completa durante seis segundos de juego y después conserva la velocidad recomendada y el estado del carril. Vuelve a ampliarse al cambiar la recomendación. En la bajada a Gokayama, por ejemplo, el aviso de hielo indica **≤35 km/h**.

### Escucha desde cada cámara

Al llegar, cambia entre **Cabina**, **Exterior** y **Andén** durante la misma melodía. La cabina amortigua los altavoces hasta que abres las puertas. Al girar la cámara exterior, el sonido sigue el lado del andén. Desde la cámara fija, el murmullo se queda cerca mientras el motor y las ruedas se alejan.

En **Pausa → Megafonía**, Auto sigue el idioma de la interfaz. Puedes fijar japonés, japonés con español o japonés con inglés. La voz anuncia el siguiente destino y el lado de salida al llegar. El cierre manual usa una frase breve en japonés que cabe en el recorrido de las hojas. El aviso previo al cierre automático admite traducción. **Sin voz** conserva la fanfarria y las campanillas.

## Qué hay dentro

- **Cabina en primera persona** en 47 paradas por Japón en miniatura. Cruza la montaña de Yasugi, el bambusal de Utsunomiya y el bosque nocturno de Ginzan Onsen.
- **JL 301** de tres coches con faros redondos, indicador de destino mecánico, carrocería verde y marfil, relojes analógicos y visor ámbar.
- **Un solo control táctil** para dos mandos en cabina. Arrastra hacia arriba para acelerar (P1–P5) y hacia abajo para frenar (B1–B7 y emergencia). También puedes usar ↑/W, ↓/S y espacio.
- **Precisión de parada** con sistema de puntos: frena para detener el tren justo en el andén — perfecta / buena / correcta / fallada, con racha de perfectas y récord guardado.
- **Ciclo día/noche completo**: amanecer, mañana, mediodía, atardecer, crepúsculo y noche cerrada, con sol y luna, estrellas, y ventanas de la ciudad que se encienden una a una al anochecer. Toca el reloj para saltar a la hora que quieras.
- **Estaciones emblemáticas** con ambientación propia: Nagoya (terminal de ladrillo), Nara (parque), Fukuoka y Tokyo (rascacielos), Motonosumi (gran torii entre pinos), Dōtonbori (pantalla gigante y el túnel bajo la ciudad) y Kamakura y Naha (la costa).
- **Japón por capas**: Monte Fuji en el horizonte, torres emblemáticas iluminadas de noche, puente de la bahía, skyline lejano, casas de tejado kawara con ventanas cálidas, postes eléctricos con cables combados, neones verticales de kanji y sakura con pétalos a la deriva.
- **El fumikiri**: un único paso a nivel en todo el anillo (tramo Ureshino → Yasugi, entre los campos de té y la subida al templo) con luces alternantes y campana kan-kan cuando el tren se acerca.
- **Sonido generado en directo** con Web Audio API: melodías de estación originales por parada, motor y traqueteo sintetizados, ambiente natural según la hora (pájaros, cigarras, grillos), puertas y murmullo de andén posicional.
- **PWA instalable** en Android e iOS, con icono propio y funcionamiento offline tras la primera visita.
- **Responsive de verdad**: HUD estilo mapa de líneas con numeración JL, áreas seguras para el notch y controles táctiles grandes.

## Sobre las melodías de estación

Las melodías que suenan al abrir las puertas son composiciones originales escritas para este juego, inspiradas en el estilo de las famosas "hassha melody" japonesas, pero **no son transcripciones de ninguna melodía real**, que siguen protegidas por derechos de autor de sus compositores.

La web y el paquete para tiendas excluyen las locuciones generadas con las voces de Apple. La versión 0.3.0 incorpora locuciones generadas con Kokoro que se reproducen sin conexión. Si tienes una versión anterior con aquellas grabaciones, **no las redistribuyas**. Consulta [LICENSES.md](LICENSES.md).

## Desarrollo local

```bash
npm install
npm run dev      # servidor de desarrollo
npm run build    # build de producción a dist/ (GitHub Pages: base /tokyo-loop/ + service worker)
npm run preview  # sirve el build de producción localmente
npm test         # typecheck de los tests + runner nativo de node
```

En el servidor de desarrollo, **Pausa → Ir a una estación** permite probar cualquier parada. El registro de rendimiento, las sondas y el comparador de melodías también están reservados a desarrollo. Para ver los menús de jugador durante esa sesión usa `?tester=0`. La web publicada y el paquete de tiendas ignoran los enlaces y los ajustes antiguos de prueba.

Para reproducir los gráficos de producción en desarrollo, ejecuta `npm run dev -- --mode production`. Tanto Pages como el paquete de tiendas leen [`.env.production`](.env.production). Las opciones de fachadas precalculadas (`JL_ALBA_HOUSES`), jardines y calzada (`VITE_JL_GARDENS`) y traviesas (`VITE_JL_TRACK_FILTER`) se pueden desactivar por separado asignándoles `0` al compilar. El filtro de traviesas solo actúa en la calidad sin antialiasing.

### Build para tiendas

```bash
npm run build:store   # → dist-store/
```

Es el mismo juego en el sabor que va dentro de un envoltorio nativo (App Store / Google Play): rutas relativas (`base: './'`, se sirve desde la raíz del origen del envoltorio), **sin service worker** —ni emitido ni registrado: el paquete ya es la copia offline— y con `import.meta.env.VITE_STORE_BUILD === '1'` para lo que el código tenga que distinguir. El build falla si se le cuela una ruta `/tokyo-loop/` o una referencia a `navigator.serviceWorker`. La carpeta `dist-store/` contiene los recursos web para un contenedor nativo. Aún hay que generar y verificar los paquetes firmados de iOS y Android antes del envío.

## Privacidad

Japan Loop no recoge ni transmite ningún dato: el récord y los ajustes viven solo en el dispositivo, y no hay cuentas, anuncios, analítica ni servicios de terceros. La política (inglés, japonés y español) es una página estática, [`public/privacy/index.html`](public/privacy/index.html), publicada en https://ruben-arconada.github.io/tokyo-loop/privacy/.

## Stack

Three.js + TypeScript + Vite. El juego genera por código la geometría, las texturas de los rótulos y el sonido. Los iconos y la imagen para compartir se incluyen como archivos PNG. Ver [LICENSES.md](LICENSES.md) para la procedencia de esos recursos y el aviso de licencia de Three.js (MIT).

## El equipo

Japan Loop lo presenta como el trabajo de un estudio indie de siete personas obsesionadas con los trenes japoneses y con Japón. **Es un guiño de ambientación**: los siete perfiles del menú "Sobre el equipo" son personajes ficticios creados para dar sabor a los créditos, no un estudio real.
