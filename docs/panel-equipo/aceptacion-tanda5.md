# Panel de aceptación — quinta tanda de la release candidate 0.2.4

Fecha: 2026-12-01. Los siete perfiles, con `informe-integracion-tanda5.md` y
el árbol final delante, cada uno con su encargo y sus propias capturas. Votos
completos, defectos y lo que comprobó cada uno: `aceptacion-tanda5.json`.

| | Nota | Poses que cambian a la primera / que empeoran | Bloqueos | Etiqueta |
|---|---|---|---|---|
| Aiko Tanabe — dirección creativa | 8 | 2 / 0 | ninguno | ninguna |
| Marco Ferretti — rendimiento | 8 | 2 / 0 | ninguno | ninguna |
| Yui Sakamoto — arte | 8 | 2 / 0 | ninguno | ninguna |
| Diego Reyes — sonido | 8 | 2 / 0 | ninguno | ninguna |
| Haruto Endo — rigor ferroviario | 8 | 2 / 0 | ninguno | ninguna |
| Lena Vogt — UX, idiomas, accesibilidad | 8 | 2 / 0 | ninguno | ninguna |
| Sam Okafor — producción | 8 | 2 / 0 | ninguno | ninguna |

**Valores por defecto** (§7 del informe): los nueve, firmados por los siete.
Nadie cambiaría ninguno para esta entrega. Lo que varios harían después de las
sondas del iPhone: estudiar encender la noche del barrio (`rownight`) si el
teléfono tiene margen, y separar de `lots` los dos arreglos que no cuestan (el
畑 junto a la terminal de Tokio, el lila de Kiyomizu).

**Lo que dijeron de la entrega, en lo que coinciden los siete.** Es honesta y
es pequeña. Dos escenas mejoran a la vista — Susukino de día (borde de calle
terminado, toldos, escaparates, gente) y Dōtonbori de noche (袖看板) —; ninguna
empeora; no cuesta más GPU de escritorio que lo publicado; arregla defectos
reales (el primer render salía sin edificios, un arranque que podía fallar,
rótulos atravesados por cables, gente sobre los arrozales, las rocas negras
de Enoshima, el HUD de la vista amplia) y encuentra y quita un 10 % de coste
oculto. **No se acerca al ×4**: la prueba a ciegas no se mueve (22 frente a
25, dentro del ruido; ×2,2 en la vista clásica y ×3,0 en la amplia), y con
paquetes de este tipo no se va a mover. Para eso hace falta un ciclo de arte
de autor — edificios modelados y texturizados, luz nocturna que toque el
suelo, tráfico — y decidirlo después de las sondas.

**Sobre subirla ya a las tiendas** (Rubén lo preguntó mientras el panel
trabajaba): los que opinaron, todos lo mismo — todavía no. Ningún teléfono ha
medido la 0.2.4, el HUD de la vista amplia no está medido con la muesca de un
iPhone, la vista de cabina por defecto está sin decidir, y la megafonía y el
envoltorio nativo siguen pendientes.

**Arreglos «si es barato» que dejaron**, y qué se hizo con cada uno: §10 del
informe. Tres hechos (dos precisiones del informe y la palanca de la vista
amplia en 4:3); uno no (los peatones en el arcén sin valla de los tramos de
borde de autor: las dos reglas probadas vaciaban la calle de Susukino por
debajo del suelo de presencia del acta).

**Lo siguiente, por lo que más se repite:** las dos sondas del iPhone, en las
dos vistas y con sonido, antes que nada (los siete); no abrir otra tanda de
paquetes y plantear el ciclo 0.3 de arte de autor (Aiko, Yui, Sam); gente por
distrito y hora, con los barrios de ocio llenos de noche (Aiko) y fuera del
arcén sin valla (Haruto); el rumor de calle siguiendo la densidad que se ve
(Diego); pasar a `#define` los fusibles de fragmento que quedan por uniform
(Marco); el botón de puertas sobre 戸締 y ATS en la vista clásica y la zona
segura del iPhone en la amplia (Lena, Diego).
