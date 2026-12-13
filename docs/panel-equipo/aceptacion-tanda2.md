# Panel de aceptación — segunda tanda de la release candidate 0.2.4

Fecha: 2026-12-01. Los siete perfiles votaron, sobre el build integrado `3e5c1d9`, cada una de las 23 puertas abiertas de `informe-integracion-tanda2.md` (firmar, firmar con condición, devolver el fusible a legacy o abstenerse), puntuaron la publicación (8 = publicar con orgullo; el consenso exige siete notas ≥ 8) y dijeron qué harían para que la siguiente tanda se vea. Respuestas completas: `aceptacion-tanda2.json`.

## Notas

| Perfil | Nota | Etiqueta | Magnitud propia (0.2.3 = 10) |
|---|---:|---|---:|
| Aiko Tanabe | 7 | ninguna | 19,5 |
| Marco Ferretti | 7 | ninguna | 19 |
| Yui Sakamoto | 7 | ninguna | 19,5 |
| Diego Reyes | 7 | ninguna | 19 |
| Haruto Endo | 7,5 | ninguna | 19 |
| Lena Vogt | 7 | ninguna | 19 |
| Sam Okafor | 7 | ninguna | 19 |

**Resultado: SIN consenso de 8.** Nadie veta la publicación como release candidate (Haruto y Lena lo dicen expresamente), pero nadie la publica «con orgullo»: Aiko y Lena porque la tanda no se ve (el plano medio cambia a la primera mirada en unas 5 de las 13 poses; a tamaño de teléfono, solo en Dōtonbori de noche), y los demás por arreglos baratos que faltaban. Etiqueta: **ninguna**, siete de siete.

## Las dos pruebas a ciegas que corrieron a la vez

- **Sesión 6** (0.2.3 frente al build integrado, mismo protocolo que las sesiones 1 y 2; otros siete jueces sin contexto): 91 de 91 por la versión nueva; **mediana de magnitud 22 → ×2,2** (era 18). Por pose, de 16 (Susukino) a 30 (Enoshima exterior, Nagoya de noche, CCTV de Tokio). Estaciones del año 7 de 7; noche 7 de 7; velocidad 7 de 7; familia en CCTV ≥ 9: 4 jueces; ordenar las horas: 0 de 7 en las dos series; lado del sol en el arranque: 2 de 7. Material y clave: `ciego-0.2.4-sesion-6/`.
- **Solo esta tanda** (candidata publicada frente al build integrado): **mediana 12 → ×1,2**; ninguna pareja prefiere la vieja; Nishiki y Susukino, «iguales» 7 de 7. Material y clave: `ciego-0.2.4-sesion-6-tanda/`.

## Los 23 puntos

| # | Punto | Aiko | Marco | Yui | Diego | Haruto | Lena | Sam |
|---:|---|---|---|---|---|---|---|---|
| 1 | D2-2 · Puerta de Aiko (−50 % de suelo liso) | con condición | — | con condición | — | firma | — | con condición |
| 2 | D2-2 · Esfera por zona → dos pools | — | firma | — | — | — | — | firma |
| 3 | D2-2 · Sombra «idéntica» → −182 tri | firma | firma | firma | firma | firma | firma | con condición |
| 4 | D2-2 · Cámara orbital con pitch mínimo | con condición | — | con condición | — | con condición | con condición | con condición |
| 5 | D2-2 · «Nada < 60 u en mid» → ranuras de casas | firma | — | — | — | firma | — | firma |
| 6 | D2-2 · `fabric` encendido antes de las sondas | firma | con condición | con condición | con condición | con condición | con condición | con condición |
| 7 | D2-3 · `__semanticDiff` con pinos y copas | firma | firma | firma | firma | con condición | — | con condición |
| 8 | D2-3 · Cordillera sin luz ni niebla, «mismo pool» | con condición | con condición | con condición | con condición | con condición | — | — |
| 9 | D2-3 · VEG-2 con el contrato real | firma | firma | firma | firma | firma | firma | con condición |
| 10 | D2-3 · Copas veladas con `air=legacy` | firma | firma | firma | — | firma | firma | firma |
| 11 | D2-1 · `facadefill` de opt-in; contraste no aplicable | firma | firma | con condición | firma | firma | firma | con condición |
| 12 | D2-1 · Downtown con columnas frías | firma | — | firma | — | firma | firma | firma |
| 13 | D2-1 · Landmarks y bloques de autor sin rótulo | firma | — | firma | — | firma | firma | firma |
| 14 | D3-1 · Labio/techo de la cabecera ≥ 1,6 | con condición | — | firma | — | firma | — | — |
| 15 | D3-1 · Pupitre ≥ 1,3 | firma | — | firma | — | firma | firma | — |
| 16 | D3-1 · Máximo de luma en el marco | — | — | con condición | — | — | — | — |
| 17 | D3-1 · Caras fuera de cuadro en legacy; cabecera sobre su media | firma | firma | firma | — | firma | firma | con condición |
| 18 | D3-1 · Horneado < 5 ms | — | con condición | — | con condición | con condición | con condición | con condición |
| 19 | D3-1 · `cabbake`/`cabceil` encendidos por defecto | con condición | firma | con condición | con condición | firma | con condición | **no: a legacy** |
| 20 | D3-1 · Techo asimétrico | — | — | — | — | firma | — | — |
| 21 | D3-2 · Tinte de hora | **no: a legacy** | **no: a legacy** | **no: a legacy** | con condición | con condición | con condición | **no: a legacy** |
| 22 | D3-3 · Colocación del pantógrafo y del aire | — | con condición | — | — | firma | — | — |
| 23 | D3-3 · Bogies en gris de techo | firma | firma | firma | — | firma | — | — |

## Qué se hace con cada condición

| Punto | Lo que decidió el panel | Estado |
|---|---|---|
| 1 | Aiko enmienda su puerta y NO la da por cumplida: `fabric` sale encendido, queda escrito que el −50 % no se alcanzó (−9,4 % / −11,7 % / 0 %; −19,4 % en la franja de 15–110 u), y la franja de 7–15 u y los tramos quiet son el primer punto de la cuarta reunión | Escrito aquí y en SISTEMAS §10; cuarta reunión convocada |
| 3, 7 | El acta se enmienda: sombra «no peor» (−182 tri, 13 pinos); `__semanticDiff` incluye `pine-foliage`, `canopy-cards` (D2-3) y `pine-trunks` (D2-2) | Comprobado por el integrador: 21 grupos exactos; con `?crowns=legacy` cambian solo esos dos y vuelven al hash anterior; pinos 159 → 146 |
| 4 | La cifra del pitch mínimo (12,3 % / 6,5 %) y el bloque de Enoshima van a la nota de versión; colisión de cámara, deuda con dueño; Enoshima exterior, pose de regresión | SISTEMAS §10 |
| 6 | `fabric` encendido SOLO como vehículo de las sondas: si una suspende por su culpa, pasa a apagado sin revertir código; `?fabric=off` es el primer peldaño; 0.2.4 no se declara final ni va a tiendas hasta que corran las dos sondas, con sonido; GPU intercalada antes del push | Compromiso escrito aquí, en SISTEMAS §9 y en `certificacion-movil-0.2.4.md`; GPU medida y declarada no resoluble (informe §2) |
| 8 | Vale como «mismo pool», pero la cordillera no puede quedar más oscura que lo que tiene delante (crepúsculo de Kiyomizu) ni trabajar por frame | Arreglo encargado (cordillera dentro del aire de su hora; `paintRidge` sale antes de `skyFloor` y no asigna) |
| 9 | VEG-2 firmado con el contrato real por Aiko, Marco, Yui, Diego, Haruto y Lena; Sam, con la condición de esas firmas | Cumplida |
| 11 | No aplicable mientras `facadefill` sea de opt-in; si se enciende, repite todas sus puertas | Escrito en SISTEMAS §11 |
| 14 | Aiko enmienda 1,6 → ≥ 1,5 (medido 1,54–1,59) y exige su A/B a ciegas: 11 poses de cabina, horneada frente a legacy, ella y Yui, ≥ 9 de 11 las dos | **La A/B NO pasó: 6 de 11 y 4 de 11.** `cabbake` va a legacy; `cabceil` sale encendido por la enmienda de abajo, firmada por los siete después del resultado |
| 16 | Yui retira «el máximo cae en el marco» y la sustituye: ningún rectángulo fuera de la luna sube más de 1/255 y la franja de la cabecera sube (31,8 → 34,2) | Cumple |
| 18 | El tiempo de horneado y los de construcción del tejido, bosquetes y cordillera van a la cabecera del PerfLog en producción; en el teléfono, > 5 ms devuelve `cabbake` a legacy | Arreglo encargado |
| 19 | Sam: con puertas abiertas, legacy. Aiko, Yui, Diego y Lena: encendidos si se cierran 14–17 por enmienda, pasa la A/B y SISTEMAS lo documenta | `cabbake` en legacy; `cabceil` encendido por la enmienda de abajo; SISTEMAS §15 escrito; el parse acepta `on` y `legacy` |
| 21 | `cabsky` queda de opt-in. Aiko retira su ΔE ≥ 3 para esta RC; manda el guard de matiz de Yui | Hecho (`?cabsky=on`) |
| 22, 23 | Haruto firma la colocación y los bogies en gris de techo; Marco pide `__table()` a HEAD | Hecho (informe §2) |

## Enmienda sobre la cabina — posterior al resultado, y declarada como tal

**La puerta 14, tal como se firmó, NO se cumplió.** Era una A/B a ciegas de los
dos fusibles de D3-1 juntos (`cabbake` + `cabceil`) frente a legacy, 11 parejas,
Aiko y Yui, y pedía que las dos eligieran la nueva en ≥ 9 de 11.

| Jueza | Nueva | Igual | Legacy | Dónde |
|---|---:|---:|---:|---|
| Aiko | **6** | 0 | 5 | las cuatro poses 4:3, nueva con magnitud 13; en las siete anchas y el arranque, 2 a 5, con magnitudes 10,2–10,5 |
| Yui | **4** | 7 | 0 | las mismas cuatro poses 4:3, magnitud 13; en las anchas «no consigo ver ninguna diferencia» |

Seis de once y cuatro de once. No es un «9 de 11» y no se presenta en ningún
sitio como una puerta pasada. Las parejas, la clave y las respuestas están en
`ciego-0.2.4-cabina/` (legacy = `?cabbake=legacy&cabceil=legacy`).

**Qué se hizo después.** Los siete votaron con ese resultado delante. Seis
(Aiko, Marco, Yui, Diego, Haruto y Lena) propusieron separar los fusibles; Sam
votó legacy para los dos, porque reescribir una puerta después de medir deja
al acta sin valor. La regla del equipo es que una puerta firmada solo se
enmienda con las siete firmas. Sam ratificó este texto, tras cambiar una frase
suya sobre la GPU cuyo umbral el instrumento no puede resolver:

> **Enmienda posterior al resultado.** Los siete acuerdan separar los dos
> fusibles.
> 1. `cabbake` sale en **LEGACY** por defecto (disponible con `?cabbake=on`).
>    No vuelve a votarse sin una A/B propia a ciegas con el techo igual en los
>    dos lados, con su puerta escrita ANTES de medir, y con `buildMs` medido en
>    un iPhone ≤ 5 ms.
> 2. `cabceil` sale **ENCENDIDO** por defecto, y no porque pase la puerta 14,
>    sino por fidelidad: el tercio superior en legacy es una superficie sin
>    modelar que las dos juezas, a ciegas, describieron como «un hueco» en las
>    cuatro poses donde entra en cuadro (4 de 4 cada una, magnitud 13; Yui no
>    eligió legacy en ninguna de las once y los cinco votos de Aiko a legacy
>    están en 10,2–10,5, en poses donde el techo casi no entra). No cuesta
>    legibilidad (contraste de instrumentos y HUD idéntico, medido) ni
>    presupuesto: la combinación que se publica, `cabceil=on` con
>    `cabbake=legacy`, mide 20 draws, 3.168 triángulos, 10 texturas y 0 luces.
>    Esa combinación no es la que probó la A/B; el integrador la capturó y Sam
>    la revisó antes de firmar. `cabceil=legacy` sigue en la escalera C2 y en
>    la tabla de fusibles; el parse acepta `on` y `legacy` para los dos, con
>    test.
>    Antes de publicar se mide la GPU de cabina a mediodía intercalada ×3,
>    `cabceil=on` (con `cabbake=legacy`) frente a los dos en legacy, y se
>    publica la cifra junto a la dispersión entre pasadas idénticas de la
>    misma sesión. Si la diferencia a favor de legacy supera esa dispersión
>    (una regresión detectable), `cabceil` vuelve a legacy sin nueva votación.
>    El umbral de +0,5 % firmado para D3-1 se declara **NO RESOLUBLE** con el
>    temporizador de escritorio; lo decide el teléfono: si la sonda de mediodía
>    del iPhone suspende, `?cabceil=legacy` es el segundo peldaño y, si con él
>    pasa, el defecto vuelve a legacy sin revertir código.
> 3. Regla para el futuro, de producción: **ninguna puerta de A/B se reescribe
>    después de medir.** La siguiente A/B de cabina lleva su puerta escrita
>    antes, con los fusibles por separado y con poses donde la superficie que
>    cambia ocupe ≥ 20 % del cuadro, en vista clásica y en amplia.

Un límite que Sam pidió dejar escrito: con la dispersión que tiene el
temporizador de escritorio, esa comprobación solo detecta una regresión
grosera, no un coste fino. «No superó la dispersión» no significa «no cuesta
nada»: la certificación de `cabceil` la da la sonda de mediodía del iPhone.

Votos:

- **Haruto Endo** — cabceil encendido y cabbake en legacy, con enmienda
- **Marco Ferretti** — cabceil encendido y cabbake en legacy, con enmienda
- **Yui Sakamoto** — cabceil encendido y cabbake en legacy, con enmienda
- **Sam Okafor** — legacy por defecto, como dice la regla firmada
- **Aiko Tanabe** — cabceil encendido y cabbake en legacy, con enmienda
- **Lena Vogt** — cabceil encendido y cabbake en legacy, con enmienda
- **Diego Reyes** — cabceil encendido y cabbake en legacy, con enmienda
- **Sam Okafor** — ratifica la enmienda de arriba, con la frase de la GPU reescrita sobre un umbral medible

## Defectos que vieron sobre el build integrado

- **Aiko** (arreglar antes de publicar si es barato): Un bloque blanco del tejido entra en primer plano delante de la cámara orbital, ocupa ~25 % del cuadro y parece una caja de juguete (ventanas pegadas, cubierta gris plana). En la candidata publicada esa zona era pradera. Es peor que la RC en esta pose.
- **Aiko** (arreglar antes de publicar si es barato): Cordillera sin niebla: más oscura y nítida que las torres veladas que tiene delante. La perspectiva aérea se invierte y se lee como un decorado de cartón.
- **Aiko** (siguiente tanda): Bosquetes en fila de copas ovaladas casi iguales: rozan el «pompón repetido» que motivó mi veto VEG-2. Se leen como masa, pero la variación de altura apenas se ve.
- **Aiko** (siguiente tanda): La llanura vacía sigue intacta. En Fukuoka la única diferencia con la candidata es la cordillera; en el CCTV de Tokio los bloques nuevos quedan en el horizonte y el suelo liso ocupa media pantalla.
- **Aiko** (siguiente tanda): Los 看板 de D2-1 son bandas horizontales pequeñas al pie de las torres y en el build integrado quedan tapados por el tejido bajo. Mi puerta de «≥ 3 columnas distinguibles en el 60 % central» no se reconoce a ojo: las fachadas del tejido se leen como ventanas pastel y la planta baja como una tira de paneles blancos.
- **Aiko** (arreglar antes de publicar si es barato): D3-1 mejora el techo (cornisa, juntas, carcasa de lámpara), pero la cabecera sigue siendo la masa oscura dominante del tercio superior. La ganancia solo se ve en 4:3, y la prueba A/B a ciegas de mi condición (2) no consta como hecha.
- **Marco** (arreglar antes de publicar si es barato): Trabajo y asignaciones nuevas en cada frame: skyFloor() (ridgeLayout.ts:183, 74 domeAt con map/forEach) más cinco arrays rgb() y un spread ANTES de la comprobación de salida, en todos los frames. Al cambiar el cielo más de 0,25/255 (continuo al atardecer y en cada cambio de zona), además, se repintan 120×8 texels con arrays por texel y se sube la textura. Son 0,62 ms por repintado en node en el Mac. Las sondas del iPhone congelan la hora y solo verían los cambios de zona.
- **Marco** (arreglar antes de publicar si es barato): La tabla de 66 poses es anterior al merge de D3-3 y D3-1: no hay __table() del HEAD real que se publica. Incumple la condición transversal (2) de Marco en la ronda 2.
- **Marco** (arreglar antes de publicar si es barato): La GPU de cabina a mediodía intercalada ×3 frente a ?fabric=off nunca se midió. El tejido cambia terreno barato por fragmentos de fachada métrica en la banda media, con la GPU de mediodía ya en ×1,17.
- **Marco** (arreglar antes de publicar si es barato): bakeMs y el informe de cabina solo se publican en DEV: en el iPhone no hay forma de leer cuánto tarda el horneado (ni la construcción del tejido, los bosquetes y la cordillera, que no se cronometran en ningún sitio).
- **Marco** (siguiente tanda): trianglesPerLot se toma de FABRIC_BUDGET y no de la geometría construida (geo.index.count/3): la comprobación de triángulos no puede fallar nunca. El contrato se mide a sí mismo.
- **Marco** (siguiente tanda): ?kanban=off solo pone a cero un uniform: el programa conserva todo el código del rótulo (varyings flat extra y ramas), así que no sirve como A/B de GPU ni como peldaño de rendimiento. Así debe constar en la escalera de fusibles.
- **Marco** (siguiente tanda): La cordillera nueva, sin luz ni niebla, sale oliva oscuro sobre un cielo y unos picos antiguos naranjas: se lee como una silueta pegada encima, no como la capa más cercana. En la candidata no estaba.
- **Marco** (siguiente tanda): La planta baja del tejido es una fila de cuadrados blancos idénticos y uniformes: se lee como una tira de paneles encendidos, no como escaparates.
- **Marco** (siguiente tanda): Aparece un bloque blanco grande muy cerca de la cámara orbital, donde en la candidata había hierba. No tapa el tren, pero corta el cuadro. Hay que confirmar si es la retícula de torres o el tejido.
- **Yui** (bloquea la publicación): Al atardecer la capa cercana de la cordillera sale como una sierra oliva oscura (luma ≈80) contra una niebla naranja de ≈140, más oscura que las torres empañadas que tiene delante. La perspectiva aérea queda invertida y en la candidata publicada no existía.
- **Yui** (arreglar antes de publicar si es barato): Al mediodía la capa cercana de la cordillera (93/130/140) tiene el mismo valor que el tejido a 100 u y más croma que las torres que tiene delante: los planos lejanos se aplastan y se lee como un decorado pegado.
- **Yui** (arreglar antes de publicar si es barato): D2-2 pone un bloque blanco en el primer plano de una pose de playa. Es el plano claro más grande del cuadro y le quita protagonismo al tren.
- **Yui** (arreglar antes de publicar si es barato): Un bloque de la fila 2 del tejido tapa las patas abiertas de la torre landmark y queda una aguja roja que se lee como campanario.
- **Yui** (siguiente tanda): La franja magenta de los bajos (S≈0,63) recorre ahora todo el horizonte: una línea de 2–3 px con croma igual o mayor que la línea amarilla del andén, que compite con los elementos lineales de la vía.
- **Yui** (siguiente tanda): En `quality=low` a 667×375, las ventanas rasantes del extremo lejano de la fila 1 de Dōtonbori bajan a astillas de 1–2 px. No he visto pop, pero hay riesgo de reptado sin MSAA.
- **Yui** (siguiente tanda): Los bajos de Dōtonbori de noche son persianas grises planas (luma ≈122) y las ventanas pastel miden dos plantas: se lee como cajas de luz y no como calle comercial.
- **Diego** (arreglar antes de publicar si es barato): Faltan cabbake/cabceil/cabsky y la regla de sincronía túnel→cabina→reverb (mismo tunnelF, τ 0,4 s en AudioEngine, prohibido el retardo visual). Sin documentar, la asimetría parece un error y alguien la «arreglará».
- **Diego** (siguiente tanda): Un frente de calle entero iluminado a 0–100 u del ojo, sin una persona y sin sonido. Comparado con la candidata (/private/tmp/claude-501/-Users-clickcom-tokyo-loop/e1b59861-02da-4399-b691-9be2283bf797/scratchpad/int/after-rc/dotonbori-cab-night.jpg), la imagen gana, pero la falta de audio por zonas se hace mucho más visible. Es deuda declarada, no una regresión.
- **Diego** (arreglar antes de publicar si es barato): Las filas P1 de sincronía con sonido (anuncio a 260 u, lluvia en nagoya-cab-night, portal, campana del paso a nivel) no se han grabado. Están en el acta como puerta de D2-1, D2-2 y D2-4 y siguen pendientes; tienen que viajar en el encargo de las sondas del iPhone.
- **Diego** (siguiente tanda): Desde cabina, el suelo de Nagoya se oscurece 300 u antes de que el ojo entre en su zona. Hoy no hay sonido de zona con el que chocar; el día que exista audio por zonas debe usar el mismo muestreo o la noche se verá antes de oírse.
- **Haruto** (arreglar antes de publicar si es barato): La cordillera nueva queda más oscura y saturada (luma 104) que las torres veladas que tiene delante (138): perspectiva aérea invertida y silueta de cartón. En esa pose es peor que la candidata.
- **Haruto** (siguiente tanda): En la pose de escaparate de los rótulos no se ve ningún kanban desde la cabina de noche: la regla de energía los apaga. Dōtonbori de noche se lee como un polígono de oficinas.
- **Haruto** (siguiente tanda): La columna tategaki dobla la arista de la torre y se ve translúcida, con las ventanas transparentándose a través. Parece una calcomanía, no un rótulo montado. Mejor un 袖看板 saliente o una columna en una sola cara.
- **Haruto** (siguiente tanda): Hay luz verde y roja a altura de señal junto a la vía: se lee como aspectos de señal, que están vetados. Ya estaban en la candidata; esta tanda no los introduce.
- **Haruto** (siguiente tanda): Susukino, el barrio de neón de Sapporo, sigue sin un solo rótulo porque los bloques de autor de ArtPass021 no llevan kanban (punto 13).
- **Haruto** (siguiente tanda): Desde la órbita, los bosquetes se leen como una fila de cúpulas verde oscuro saturado, más seto de cartón que 雑木林 o 屋敷林.
- **Lena** (siguiente tanda): Un bloque del tejido ocupa el primer plano de la cámara orbital, un ~20 % del cuadro. A 667 con HUD queda bajo la palanca. No tapa el tren, pero es una losa gris donde antes había prado.
- **Lena** (siguiente tanda): El tejido tapa el pie del hito rojo de la llegada a Kamakura y solo asoma la aguja. Resta a «¿dónde estoy?» en la aproximación.
- **Lena** (siguiente tanda): La banda blanca de bajos del tejido de Dōtonbori de noche queda pegada al borde superior del cartel de velocidad 250 y le quita silueta por arriba. Se sigue leyendo. Debería medirse con mi puerta D2-1(c), contraste del cartel frente a su fondo inmediato con y sin tejido.
- **Lena** (arreglar antes de publicar si es barato): No figura el resultado de dos condiciones firmadas: contraste del HUD sobre la cabina horneada (D3-1, condición 2) y reptado del pantógrafo a 667 low (D3-3). Pasan según mis medidas, pero deben quedar escritas con cifras.
- **Lena** (siguiente tanda): El fusible streets se declara encendido y ?streets=off se acepta, pero no hay código que lo lea porque D2-5 no ha entrado. Un tester que lo use como peldaño cree que apaga algo.
- **Sam** (bloquea la publicación): D3-1 y D3-2 no están documentados: faltan cabbake, cabceil y cabsky en la tabla de fusibles, y `cabceil=legacy` en la escalera C2. Es la condición (6) de Sam en D3-1.
- **Sam** (bloquea la publicación): cabBake 'on' y cabCeil true por defecto con las puertas 14, 15 y 16 abiertas. El parse fija el valor por defecto en el código y no acepta ?cabbake=on ni ?cabceil=on, así que pasar a legacy sin perder el A/B requiere tocar el parse.
- **Sam** (arreglar antes de publicar si es barato): La tabla «Integrado» (table-int1.json, 05:48) es anterior al commit de cabina 3e5c1d9 (05:57). Los programas se comparan con protocolos distintos: RC precalentada 120–143 frente a 105–130. No demuestra la cuenta idéntica que pedían Sam (D2-1 a) y Marco.
- **Sam** (bloquea la publicación): Falta la GPU intercalada ×3 que exigen D2-1 (≤ +2 %), D2-2 (≤ +5/+6 %) y D3-1 (≤ +0,5 %). Además, el informe dice que no hay medida, pero table-int1.json contiene una de un solo pase: mediana de cabina a mediodía 1,13× la RC. Es ruido, pero tiene que declararse.
- **Sam** (arreglar antes de publicar si es barato): Incumplen la separación de commits firmada: el neón tenía que ir solo en el primer commit, la retícula de torres sola, y cabbake, cabceil y cabsky en tres commits. La reversión solo existe por fusible y el informe no lo declara.
- **Sam** (arreglar antes de publicar si es barato): streets: true por defecto con D2-5 sin integrar: la cabecera del PerfLog dirá que las calles están encendidas en una build que no las tiene.
- **Sam** (siguiente tanda): De noche, los bajos del tejido youth se leen como una banda blanca uniforme (tapia iluminada), no como escaparates. Con ?fabric=off la luma de Dōtonbori baja de 62,50 a 55,61 (+12 % por el tejido).
- **Sam** (siguiente tanda): Un bloque del tejido en primer plano ocupa casi un cuarto del cuadro: caja lisa con ventanas sobredimensionadas que tapa el paisaje de tierra. En la candidata no estaba (int/after-rc/enoshima-exterior-day.jpg).
- **Sam** (siguiente tanda): La cordillera nueva sale en un cian saturado y plano detrás de las torres; se lee como recorte. Afecta a la condición (c) de Yui (monótona hacia el color de la niebla).
- **Sam** (siguiente tanda): La garantía de que los pinos tiran los mismos dados es una comprobación por indexOf sobre el texto del fuente, no un recuento de llamadas a rngVeg.

## Lo que cada perfil haría para que se vea (semilla de la cuarta reunión)

**Aiko Tanabe**
- Bajar la lente de cabina de 68° a ~60° en 4:3 y 16:10, como ya hace el móvil apaisado, con `?frame=legacy` para volver. Es la pregunta de una línea que el acta de la ronda 3 debía elevar a Rubén y que sigue sin respuesta. — *+2 a +4 sobre la mediana (de ~19 a ~22).*
- Construir la franja de 7–15 u y los tramos quiet: frente de calle pegado a la valla (muros bajos, postes de luz, máquinas expendedoras, casas de dos plantas, aparcamientos de bicicletas) y, en los tramos quiet, arrozales y huertos parcelados en lugar de pradera lisa. — *+3 a +5 sobre la mediana; es la pieza que falta del ×1,8.*
- Un suelo con material de verdad: un albedo por zonas en el shader del terreno (parcelas de asfalto y grava, juntas, arrozales con agua en quiet) y D2-5 con contraste real, no entre 0,08 y 0,20. — *+2 a +3 sobre la mediana.*
- Rótulos de noche con energía: 看板 verticales emisivos que rebasen la luma neutra en las calles youth y downtown, de varios pisos, con color saturado y reflejo en el balasto. — *+1 a +2 sobre la mediana (solo poses de noche).*

**Marco Ferretti**
- Encuadre de cabina: mover el ojo hacia la luna y/o estrechar el FOV vertical en 4:3 y 16:10, para que la cabecera y el pupitre pasen de ser ~57–64 % del cuadro a ~30 %. El mundo que ya hemos pagado ocupa el doble de pantalla. — *Es la palanca más grande que queda: de ×1,8–1,9 a ×2,5–3 en mediana, porque las poses 4:3 son las que anclan la mediana hacia abajo.*
- Llenar la llanura de verdad: levantar la prohibición de la franja 7–15 u junto a la valla y el «nada en tramo quiet» con una segunda fila de cubiertas bajas, aparcamientos y traseras de lote, al 100 % de su energía y sin igualar el valor del suelo. — *+0,5 a +1 en mediana de día (unas 5 poses).*
- Que la noche de ciudad brille de verdad: soltar el tope «noche intacta ≤ +10 %» en downtown y youth, poner tarjetas de luz de calle y escaparate (el glowCards que ya existe) a lo largo del frente del tejido, y dejar el tejido a energía 0,9 también fuera de youth. — *+1 a +2 en las 2 poses nocturnas de la prueba. En la mediana, +0,3 a +0,5.*
- Horizonte con forma: cambiar el blanco vacío del horizonte diurno por una silueta lejana de ciudad y montaña con perspectiva aérea fuerte (tarjetas sin luz en una sola malla, como la cordillera), y corregir el tono de la cordillera al atardecer. — *+0,3 a +0,5 en mediana.*

**Yui Sakamoto**
- Reencuadre de la cabina, que hay que elevar a Rubén: bajar el pupitre y la cabecera para que la luna ocupe ≥ 65 % del cuadro (hoy ≈40 % en 4:3), o un modo de cabeza adelantada. La mitad del cuadro es idéntica en las 11 poses de cabina: con este peso ninguna mejora de mundo puede doblar la primera mirada. — *Es la que más mueve: estimo ×1,3–1,5 sobre la mediana en las poses de cabina.*
- Perspectiva aérea y estructura de valor de verdad, sin «energía neutra»: niebla por distancia más fuerte en los planos lejanos (torres, cordillera y tejido lejano fundiéndose hacia la banda), primer plano más oscuro y contrastado, y una relación sol/sombra ≥ 1,6 en las fachadas (lo que pretendía facadefill, pero empujado). Tres planos de valor legibles en una miniatura en blanco y negro. — *×1,15–1,25 en las poses de día.*
- Noche comercial encendida: los kanban y los bajos de los distritos youth y downtown emiten de noche con color saturado y su reflejo en el suelo mojado o la losa (tarjeta aditiva barata, sin bloom). Los bajos grises de Dōtonbori (luma ≈122, persiana plana) pasan a escaparates con rótulo luminoso. — *×1,2–1,3 en las poses nocturnas de ciudad; poco en la mediana global.*
- Variedad de material en el tejido y las torres: 5–6 familias de acabado (azulejo cálido, hormigón, cristal oscuro, chapa) con su color por instancia y remates de cubierta (depósitos, aire acondicionado, carteles de azotea) en la misma malla. Hoy todo es el mismo gris lila con la misma retícula de ventanas. — *×1,1–1,15.*

**Diego Reyes**
- Calle viva de noche, en imagen y en sonido a la vez: siluetas de peatones (sprites fusionados, el LOD que ya existe para pasajeros) a lo largo de la fila 1 del tejido youth/business, y la primera capa de audio por zonas, una base de calle (murmullo, tintineo de comercio) gobernada por la misma AmbienceTrack que ya tiñe el suelo. — *+1,5 a +2 en las tres poses nocturnas de ciudad; mediana +0,5 a +1.*
- Suelo mojado que refleja el neón: cartas aditivas estiradas en vertical bajo cada rótulo y cada ventana encendida de la fila 1, con su intensidad atada a la misma wetness que ya gobierna darkGroundSoak (empieza y acaba con el sonido de la lluvia). — *+2 en las poses nocturnas con lluvia, +0,5 en la mediana: solo se ve de noche y con lluvia.*
- Bajar la lente de cabina en 4:3 y 16:10 de 68° a ~60° (lo que ya hace el móvil apaisado), con ?frame=legacy para volver. La cabina ocupa medio cuadro y es idéntica antes y después: más mundo en el parabrisas multiplica todo lo que ya se ha hecho fuera. — *+1 a +1,5 en la mediana, por ser la única que toca nueve de trece poses.*
- Rellenar la franja de 7–15 u junto a la valla, que hoy es el 51–64 % del suelo liso: canaletas de cable, matorral bajo y postes de señal pintados, en una malla fusionada por tramo y sin altura que tape nada. — *+1 en las poses de día con llanura; mediana +0,5.*

**Haruto Endo**
- Neón de verdad en los distritos youth de noche: 袖看板 (cajas de rótulo SALIENTES, perpendiculares a la fachada, que se escorzan desde la cabina en lugar de ser una capa plana) y paredes de rótulos con emisión por encima de la de las ventanas, solo en Dōtonbori, Shinsekai, Susukino, Fukuoka (Nakasu) y Kabukichō-tipo. Se levanta la regla «nunca más energía que las ventanas que tapa» solo para esa familia. — *En las 3–4 poses nocturnas youth, de 10 a 13–15. En la mediana de las 13, +1 a +1,5.*
- Encuadre de cabina: bajar la lente en 4:3 y 16:10 de 68° a ~60°, como ya hace el móvil apaisado, para que el parabrisas pase del ~40 % al ~50 % del cuadro. Con ?frame=legacy para volver. — *Es lo que más mueve: +2 a +3 en la mediana. Es el techo estructural que ya señalamos en las rondas 2 y 3.*
- El primer plano ferroviario, que ocupa el tercio inferior del parabrisas en todas las poses de cabina: 架線柱 con ビーム y 碍子 en vez del poste suelto, canaleta de cables (トラフ) a un lado de la vía, 地上子 ATS entre carriles al llegar a estación, hombro de balasto con su talud, y brillo de cabeza de carril. — *+1 a +1,5 en la mediana, porque se ve en casi todas las poses.*
- Perspectiva aérea y hora: la cordillera y el horizonte lejano toman el color de la bruma de su hora (en el crepúsculo, más clara y cálida que lo que tienen delante, nunca más oscura), y el alba se distingue del crepúsculo (defecto anotado por Lena). — *+0,5 a +1. Sobre todo quita un «peor que la candidata» en la pose del crepúsculo.*

**Lena Vogt**
- Reabrir el encuadre apaisado. Hoy la cabina y el HUD tapan más de la mitad del cuadro a 667×375. Propongo bajar la cabecera y el pupitre o abrir la lente para que la luna ocupe ≥ 60 % de la altura útil, con el tope sacado de los rects reales del DOM del HUD y de la safe-area, no a ojo. — *+2 a +3 en la mediana a tamaño de teléfono; menos en las capturas de escritorio sin HUD*
- Neón de verdad en los distritos youth de noche (Dōtonbori, Shinsekai, Hiroshima, Fukuoka…): rótulos verticales emisivos grandes y saturados, con halo del sistema de halos existente, más brillantes que las ventanas. Sin la condición «nunca más saliente que la ventana». — *+1 a +1,5 en la mediana; +3 o más en las poses nocturnas youth*
- La hora del día que se ve: tinte de la sala de cabina con el ΔE ≥ 3 de Aiko en vez del guard de 10° (solo en el forro, nunca en instrumentos ni HUD), más un atardecer y un alba distinguibles en cielo y niebla. Lo anoté como defecto en la sesión 2. — *+0,5 a +1 en la mediana; mucho en la lectura «¿qué hora es?»*
- Rellenar a ras de suelo la franja de 7–15 u junto a la valla, que hoy es el 51–64 % del suelo liso visible: setos, muretes, aparcamientos de bicis, máquinas, maleza, todo por debajo de la altura de los carteles de vía y preguntando a groundHeightAt. — *+1 en la mediana; cerraría por fin la puerta de Aiko*

**Sam Okafor**
- Encuadre de cabina: devolverle al exterior el cuadro que hoy ocupa la cabina oscura. Hoy la cabecera y el pupitre ocupan entre el 40 y el 50 % de la imagen en 4:3. La propuesta es una cámara algo más adelantada y alta, o una luna aparente mayor, conservando instrumentos, rótulos y cotas. — *+3 a +5 en la mediana (de ~19 a ~23). Es lo que más mueve por unidad de coste.*
- Matar la llanura lisa del suelo: calles como geometría (D2-5), más parcelas legibles en el suelo entre la valla y el tejido (aparcamientos, solares, arrozales 田んぼ con sus diques en quiet/green) y relleno bajo en la franja de 7–15 u que hoy se prohíbe (muros, setos, 自販機, bicis). — *+2 a +4 si se hace con dirección de arte; +1 si se condiciona otra vez a «energía neutra».*
- Que el tejido toque el suelo y tenga volumen: que proyecte sombra (o lleve oclusión de contacto horneada en la base), que la fila 1 tenga un tejadillo o toldo en los bajos, y que de noche los bajos sean escaparates con ritmo y no una banda blanca uniforme. — *+1,5 a +2,5.*
- Halo nocturno barato en ventanas, neón y faroles: un glow por sprite o tarjeta aditiva en los emisores (como glowCards), sin pase de posprocesado. — *+1 a +2 en las poses nocturnas; en la mediana, +1.*
