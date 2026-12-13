# Panel de aceptación — personajes 2D (todos sprites, vivos, y los colegiales)

Fecha: 2026-12-11. Los siete perfiles, con `informe-personajes-2d.md`, las
cifras de la medida final y los dos árboles delante — el integrado (código
`61b47a6`) en un servidor y lo publicado (`3e39ec6`) en otro —, cada uno con
su encargo y sus propias series con el reloj corriendo. Votos completos,
defectos y lo que comprobó cada uno: `aceptacion-personajes-2d.json`.

| | Nota | Todo en 2D | Se mueven más | Bullicio ciudad / sosiego rural | Colegiales | Bloqueos |
|---|---|---|---|---|---|---|
| Aiko Tanabe — dirección creativa | 8 | sí | sí | en parte | sí | ninguno |
| Marco Ferretti — rendimiento | 8 | sí | sí | en parte | sí | ninguno |
| Yui Sakamoto — arte | 8 | sí | sí | en parte | sí | ninguno |
| Diego Reyes — sonido | 8 | sí | sí | en parte | sí | ninguno |
| Haruto Endo — rigor ferroviario | 8 | sí | sí | en parte | sí | ninguno |
| Lena Vogt — UX, idiomas, accesibilidad | 8 | sí | sí | en parte | sí | ninguno |
| Sam Okafor — producción | 8 | sí | sí | en parte | sí | ninguno |

**Valores por defecto** (§3 del informe): `npc3d` apagado, `npclife`
encendido y `kids` encendido, firmados por los siete; `walkaround` apagado,
por seis (Yui se abstiene: «no es mi área»). Nadie cambiaría ninguno.

**En lo que coinciden los siete.** Se publica: ninguno bloquea, y los siete
dan las mismas cuatro respuestas — ya no hay figuras 3D, la gente se mueve
más, los colegiales están, y **el contraste entre ciudad bulliciosa y campo
sosegado se cumple solo en parte**: está en las cifras y se nota poco a
simple vista, menos aún a tamaño de móvil. El informe lo dice de sí mismo
(D12). Lo que queda —Nara, el coste, nada medido en un iPhone— lo dan por
medido y declarado. Ningún texto afirma «×4».

**Lo que destacó cada uno.** Aiko: en el campo, antes vacío, el cambio se ve
a la primera, y la fila de colegiales de Takayama es la mejor imagen de la
entrega; en Dōtonbori, en cambio, la calle no se ve más llena que antes.
Marco: contrastó la sección de coste cifra a cifra con su fuente y cuadra; en
el código no hay asignaciones por fotograma ni escrituras sin marcar su
rango, y el freno (`?npclife=off&kids=off`) devuelve la calle publicada al
número. Yui: las dos filas nuevas casan con los adultos y la gorra no tapa la
vía, el borde del andén ni el 駅名標. Diego: la entrega no toca el audio.
Haruto: nadie pisa hacia el borde ni cruza la línea amarilla al llegar el
tren, y de noche no hay niños. Lena: a tamaño de teléfono la vida del andén
se ve desde la cabina; no hay textos nuevos y los fusibles no escriben en
`localStorage`. Sam: diez cifras contrastadas, todas exactas; publicar es un
fast-forward y la versión sigue en 0.2.4. Lena y Sam lo dicen con las mismas
palabras: publicar esto es mejor para Rubén que dejar lo publicado.

**Lo que encontraron y el informe no tenía** (detalle en §9 del informe):

- Lo primero que se ve —Tokio, parado en cabina a las 7:30— no enseña la
  mejora: los colegiales son un racimo de 3–5 px amarillos tras la barandilla
  (Aiko).
- Todos los niños visten igual, y eso se lee como colegio privado; adultos
  clónicos vecinos en lo rural (Yui).
- En la excursión llevan la ランドセル; el 通学帽 amarillo es del que va
  andando, y a veces hay un colegial solo con él en la cola del tren (Aiko,
  Haruto).
- Lo rural se lee como una hilera ordenada junto a la valla, no como un
  pueblo (Haruto).
- El rumor de calle sigue la urbanidad antigua, no a la gente nueva: Tokio
  suena igual con el doble de gente y Nishiki no suena a calle (Diego).
- Con `?street=off` la rejilla de obstáculos (15 MiB) no se suelta; bucles
  O(n²) en el paso de la calle con colegiales, que encajan con los picos de
  0,86 ms (Marco).
- En Hiroshima a las 8:00 los colegiales quedan casi siempre tapados, y el
  informe decía «se ven» sin matiz (Sam).
- Los tamaños «en teléfono» del informe eran píxeles físicos, no puntos
  (Lena).
- La batería pasa del minuto con la máquina cargada: 63,0, 63,8 y 65,7 s
  (Marco, Diego, Sam).

**Arreglos «si es barato»**, y qué se hizo con cada uno: §9 del informe. Las
dos precisiones del informe, hechas. El único de código (soltar la rejilla
con `?street=off`, una línea) **no**: se publica exactamente el código que el
panel juzgó, y queda el primero de la siguiente tanda.

**Lo siguiente, por lo que más se repite:** que Rubén lo juegue en su iPhone
—llegando a Takayama o Kōyasan a las 8:00 y a Nagoya a mediodía— y decida el
rodeo, la hilera rural y Nara (seis de los siete); arreglar Nara (Aiko, Haruto, Lena,
Sam); bullicio y sosiego legibles a escala de pantalla, cerca de la vía
(Aiko, Yui, Haruto, Lena); ropa variada en los niños y sin clones vecinos
(Yui, Haruto); el rumor de calle siguiendo a la gente y a la hora, tras un
fusible nuevo (Diego); quitar los bucles O(n²), recortar el plan de la calle
y devolver la batería por debajo del minuto con margen (Marco, Sam).
