# Hojas de la entrega «personajes 2D»

Material para el panel de aceptación. Acompaña a
[`../informe-personajes-2d.md`](../informe-personajes-2d.md).

- **Integrado** = `61b47a6` (rama `rc-0.2.4`). **Publicado** = `3e39ec6`.
- Todas salen de un Chrome headless por CDP con `--mute-audio`, sobre el
  servidor de desarrollo (`localhost:5400` integrado, `localhost:5403`
  publicado), salvo `partida-prod-…`, que es el build de producción.
- Las hojas `calle-…` y `partida-…` son de la **medida final** (2026-12-11,
  commit `61b47a6`). Las `anden-…` son de la medida del andén (2026-12-10,
  commit `eb38a2b`); desde entonces el andén solo cambió en cuándo un
  colegial cambia de ropa (`368f624`, `917c411`, `61b47a6`), que de día no se
  ve en una hoja.
- En dos hojas (`partida-arranque-int-c1-cab.jpg`, último fotograma, y
  `partida-prod-arranque-cab-exterior-anden.jpg`, el de la cámara exterior)
  aparece el aviso del tutorial «The sky is yours» tapando parte de la
  escena. Es el tutorial del juego, no un defecto de esta entrega.
- Son JPEG de hasta 1.600 px de ancho (las hojas completas, 1.560 o 1.600;
  los recortes y ampliaciones, de 960 a 1.520): sirven para ver **qué hay** en
  el cuadro. Para juzgar movimiento hay que abrir el juego (el arnés congela la
  hora: ver AGENTS.md, «Personajes», punto 9).

## La calle desde la cabina (`calle-…`, medida final)

| Fichero | Qué muestra |
|---|---|
| `calle-llegada-tokyo-8h.jpg` | Llegada en cabina a Tokio a las 8:00: integrado arriba, publicado abajo, t = 8, 9, 10 y 11 s |
| `calle-llegada-nagoya-8h.jpg` | Lo mismo en Nagoya |
| `calle-llegada-takayama-8h.jpg` | Lo mismo en Takayama (zona tranquila: lo publicado no tiene a nadie en la calle) |
| `calle-llegada-nara-8h.jpg` | Lo mismo en Nara (ídem) |
| `calle-lo-mas-raro-vida-y-ninos.jpg` | Lo más raro que encontró el medidor de la calle: los dos únicos pares a < 0,4 u del integrado (Nara, a 53 y 107 u), el colegial a 12 u tras el montante de la cabina en el primer segundo de la llegada (sus píxeles reales en magenta) y el niño de Nagoya a 102 u con 1 px visible |
| `calle-recortes-arranque-tokio-dpr2.jpg` | Los 26 recortes ×4 de los colegiales que el **rayo** dio como «solo gorra» en el arranque de Tokio. Arriba el fotograma, abajo los píxeles reales del niño en magenta: 25 casi enteros, 1 parcial. La barandilla del corredor corta el rayo de la cintura; el niño se ve |

## La partida real (`partida-…`, medida final)

| Fichero | Qué muestra |
|---|---|
| `partida-arranque-int-c1-cab.jpg` | Arranque real del integrado (bucle de verdad, sin arnés), cabina: seis fotogramas, de 7:33 a 8:53, de los 40 s medidos (que llegan a las 9:02). Colegiales en la acera de Tokio |
| `partida-arranque-int-c1-exterior.jpg`, `…-platform.jpg` | El mismo arranque desde la cámara exterior y la de andén |
| `partida-arranque-pub-c1-cab.jpg`, `…-exterior.jpg`, `…-platform.jpg` | Lo mismo en lo publicado |
| `partida-viaje-int-1-yokohama-zoom.jpg` / `partida-viaje-pub-1-yokohama-zoom.jpg` | Llegada real a Yokohama en el viaje Tokio→Nara, ampliada: integrado / publicado |
| `partida-viaje-int-2-susukino.jpg` / `partida-viaje-pub-2-susukino.jpg` | Parada de Susukino del mismo viaje, seis fotogramas desde justo antes de abrir las puertas: integrado / publicado. (Que no hay figuras 3D se demuestra recorriendo el grafo, no con esta hoja: informe §4.2) |
| `partida-viaje-int-3-nishiki.jpg` | Parada de Nishiki (el mercado se ve tranquilo: declarado) |
| `partida-viaje-int-4-nara.jpg` / `partida-viaje-pub-4-nara.jpg` | Parada de Nara: integrado / publicado |
| `partida-ciudad-vs-rural-8-cab-int.jpg` / `…-pub.jpg` | Arriba Dōtonbori, Nagoya y Susukino; abajo Takayama, Karuizawa y Kōyasan; cabina, 8:00 |
| `partida-ciudad-vs-rural-13-anden-int.jpg` / `…-pub.jpg` | Las mismas seis desde la cámara de andén a las 13:00 |
| `partida-ciudad-vs-rural-8-cab-zoom-dotonbori-karuizawa.jpg` | Ampliación ×2: Dōtonbori (colegiala y gente) frente a Karuizawa (un niño). Enseña lo poco que se nota la diferencia a escala de pantalla (declarado) |
| `partida-noche-dotonbori-22-llegada-int.jpg` / `…-pub.jpg` | Llegada a Dōtonbori a las 22:00: cola, empleado y calle de noche, sin niños |
| `partida-noche-dotonbori-22-anden-int.jpg` | La misma parada desde la cámara de andén |
| `partida-lluvia-nagoya-8-llegada-int.jpg` | Llegada a Nagoya a las 8:00 con lluvia |
| `partida-fusible-def-susukino-nishiki.jpg` | Susukino y Nishiki a las 8:00 con los valores por defecto |
| `partida-fusible-npc3d-susukino-nishiki.jpg` | Con `?npc3d=on` (vuelven las figuras 3D de prueba) |
| `partida-fusible-npclifeoff-susukino-nishiki.jpg` | Con `?npclife=off` |
| `partida-fusible-kidsoff-susukino-nishiki.jpg` | Con `?kids=off` |
| `partida-fusible-walkon-susukino-nishiki.jpg` | Con `?walkaround=on` (el rodeo, que se publica apagado) |
| `partida-fusible-pub-susukino-nishiki.jpg` | Lo publicado en las mismas dos poses |
| `partida-relevo-c-nara-exterior-2004-antes-despues.jpg` | Nara, cámara exterior, 20:04: fotograma antes y después de que un colegial del andén cambie de ropa. Son idénticos (0 px distintos): está detrás del tren |
| `partida-relevo-b-nagoya-exterior-llegada-2014-antes-despues.jpg` | Lo mismo en Nagoya a las 20:14 |
| `partida-capcheck-exterior-1030-ninos-140u-con-sin-x8.jpg` | Ampliación ×8, con y sin los niños de la excursión a 134–152 u: solo asoma la gorra, 1–3 px (declarado) |
| `partida-capcheck-cabina-0730-nino-63u-con-sin-x8.jpg` | El caso de cabina que el rayo dio como «solo gorra»: se ve el 78 % del cuerpo |
| `partida-telefono-cab-arranque.jpg` | Arranque en formato de teléfono (844×390, DSF 3), cabina |
| `partida-telefono-cab-ninos-56u-zoom4.jpg` | Teléfono, ampliación ×4: cuatro colegiales a 56 u; las gorras amarillas se distinguen |
| `partida-prod-arranque-cab-exterior-anden.jpg` | Build de **producción** servido en `localhost:5460/tokyo-loop/`: cabina, exterior, andén y «Acerca de» con la línea `v0.2.4 · 61b47a6` |

## El andén (`anden-…`, medida del 2026-12-10 sobre `eb38a2b`)

Cuatro fotogramas a 1 s, 844×390, tren de 60 a 35 u del marcador, 8:04–8:13.
En cada hoja, el integrado (`eb38a2b`) arriba y lo publicado abajo.

| Fichero | Qué muestra |
|---|---|
| `anden-tokyo-cab.jpg`, `anden-tokyo-platform.jpg`, `anden-tokyo-exterior.jpg` | Tokio desde la cabina, la cámara de andén y la exterior: la cola con colegiales de gorra amarilla |
| `anden-susukino-cab.jpg`, `…-platform.jpg`, `…-exterior.jpg` | Susukino (bajo marquesina oscura: las figuras se distinguen poco desde la CCTV, declarado) |
| `anden-nara-cab.jpg`, `…-platform.jpg`, `…-exterior.jpg` | Nara (cola tranquila; desde la exterior, apenas un punto, declarado) |
