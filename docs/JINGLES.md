# Jingles de estación (発車メロディ)

> Rama `rc/jingles`, sobre `0.2.4 · 9330ae8`. Encargo de Rubén (2026-12-04):
> «que cada estación tenga un jingle único e increíble y diferenciado de los
> demás, es parte esencial de la ambientación del juego y al igual que en
> Japón servirá para diferenciar estaciones».

Cada una de las treinta estaciones tiene ya su propia melodía de salida,
**compuesta a mano** —nota a nota, con su modo, su tempo, su compás, su
instrumento y su cadencia— en `src/data/jingles.ts`, y **sintetizada en el
momento** con Web Audio (`src/audio/jingleSynth.ts`, sobre el catálogo de voces
de `src/audio/jingleVoices.ts`). No se ha añadido ningún fichero de audio: lo
que viaja en el bundle es la partitura.

Suena donde sonaba la de antes: al abrir puertas, después del timbre, en bucle
con 0,7 s de respiro hasta que cierran. Lo que cambia es qué suena.

## Cómo escucharlos

1. Abre el juego con `?tester=1`. En la PWA instalada, donde la URL no llega:
   siete toques en menos de cuatro segundos sobre la línea de versión de
   «Acerca de».
2. **Pausa → Rendimiento → «🎵 Jingles de estación (escuchar los 30)»**.
3. En cada fila, **▶** toca el jingle nuevo y **«Antes»** la melodía publicada
   de esa misma estación; once filas dicen **«mudo»**, porque allí no sonaba
   nada. Cada toque corta el anterior.
4. **«Todos seguidos»** recorre los treinta en el orden de la vuelta, con 1,3 s
   entre uno y otro; **«Parar»** corta.

Se oyen al nivel y por el camino del andén (volumen 0,4, la misma
reverberación), con el juego en pausa detrás. Esa pantalla solo existe con
`?tester=1` y nunca en el build de tienda: `test/buildFlavours.test.ts` lo
comprueba en cada `npm test`.

En juego, **`?jingles=legacy`** devuelve las melodías publicadas, fallo
incluido, para comparar en el propio andén.

## Lo que sonaba antes: inventario y diagnóstico

`src/data/melodies.ts` no componía una melodía por estación: **sorteaba** una
de seis plantillas y una de seis tónicas con un hash del identificador.

Común a las treinta: **una campana** (la voz `bell` del motor), **pentatónica
mayor** más dos notas de paso, **132 bpm en 4/4**, entre 4,0 y 5,3 s, y un
final a propósito sin resolver (todas acaban en el segundo grado).

| # | Estación | Plantilla | Tónica | Duración | Notas (· = silencio) |
|---|---|---|---|---|---|
| JL01 | Tokyo | 3 | Sol | 5,0 s | G4 A4 B4 E5 B4 D5 E5 · B4 G4 A4 |
| JL02 | Yokohama | 6 | Do | 4,5 s | A4 E4 C4 D4 G4 A4 · E4 G4 D4 |
| JL03 | Susukino | 2 | Do | 4,8 s | A4 G4 E4 C4 E4 B4 A4 · G4 D4 D4 |
| JL04 | Nishiki | 6 | Mi | 4,6 s | C♯5 G♯4 E4 F♯4 B4 C♯5 · G♯4 B4 F♯4 |
| JL05 | Nara | 5 | Sol | 4,0 s | G4 B4 D5 E5 D5 E5 · F♯5 D5 B4 A4 |
| JL06 | Koyasan | 5 | — | 4,1 s | **mudo** |
| JL07 | Kanazawa | 3 | Fa | 5,0 s | F4 G4 A4 D5 A4 C5 D5 · A4 F4 G4 |
| JL08 | Takayama | 4 | — | 5,3 s | **mudo** |
| JL09 | Uji | 5 | Do | 4,1 s | C4 E4 G4 A4 G4 A4 · B4 G4 E4 D4 |
| JL10 | Kiyomizu | 2 | — | 4,8 s | **mudo** |
| JL11 | Shirakawa-go | 5 | Sol | 4,1 s | **idéntica a Nara** |
| JL12 | Arashiyama | 5 | Mi | 4,1 s | E4 G♯4 B4 C♯5 B4 C♯5 · D♯5 B4 G♯4 F♯4 |
| JL13 | Fukuoka | 3 | — | 5,1 s | **mudo** |
| JL14 | Karuizawa | 2 | — | 4,8 s | **mudo** |
| JL15 | Hiroshima | 1 | La | 5,0 s | A4 C♯5 F♯5 C♯5 D5 F♯5 · F♯5 E5 C♯5 B4 |
| JL16 | Chukagai | 6 | La | 4,6 s | F♯5 C♯5 A4 B4 E5 F♯5 · C♯5 E5 B4 |
| JL17 | Nagoya | 4 | — | 5,3 s | **mudo** |
| JL18 | Sendai | 5 | Do | 4,1 s | **idéntica a Uji** |
| JL19 | Fushimi Inari | 2 | — | 4,8 s | **mudo** |
| JL20 | Dotonbori | 1 | — | 5,0 s | **mudo** |
| JL21 | Otaru | 4 | Re | 5,3 s | F♯4 B4 A4 G4 B4 A4 · F♯4 E4 D4 E4 |
| JL22 | Yoshino | 6 | — | 4,6 s | **mudo** |
| JL23 | Shizuoka | 1 | — | 5,0 s | **mudo** |
| JL24 | Kawasaki | 1 | Re | 4,9 s | D4 F♯4 B4 F♯4 G4 B4 · B4 A4 F♯4 E4 |
| JL25 | Kamakura | 2 | Mi | 4,8 s | C♯5 B4 G♯4 E4 G♯4 D♯5 C♯5 · B4 F♯4 F♯4 |
| JL26 | Enoshima | 3 | Do | 5,0 s | C4 D4 E4 A4 E4 G4 A4 · E4 C4 D4 |
| JL27 | Himeji | 1 | — | 5,0 s | **mudo** |
| JL28 | Kobe | 4 | Sol | 5,2 s | B4 E5 D5 C5 E5 D5 · B4 A4 G4 A4 |
| JL29 | Shinsekai | 4 | Sol | 5,2 s | **idéntica a Kobe** |
| JL30 | Ginza | 4 | Do | 5,1 s | E4 A4 G4 F4 A4 G4 · E4 D4 C4 D4 |

Por qué se parecían:

1. **Un solo instrumento, una sola escala, un solo tempo.** Lo único que
   cambiaba entre estaciones era el contorno, y ni eso: había seis.
2. **Seis melodías para treinta estaciones**, transpuestas a tónicas vecinas
   (Do, Re, Mi, Fa, Sol, La: el comentario del código dice que era para
   «mantener un aire de familia»). Entre cuatro y seis estaciones compartían
   cada plantilla; transpuesta, el oído la reconoce igual.
3. **Tres parejas idénticas**, misma plantilla y misma tónica: Nara y
   Shirakawa-go, Uji y Sendai, Kobe y Shinsekai. Solo las separan unos
   milisegundos de humanización.
4. **Once estaciones mudas.** `ROOTS_HZ[(h >> 3) % 6]` desplaza CON signo: para
   un hash de 2³¹ o más da un índice negativo, la tónica sale `undefined`,
   todas las frecuencias `NaN`, y el motor se salta cada nota sin error.
   Koyasan, Takayama, Kiyomizu, Fukuoka, Karuizawa, Nagoya, Fushimi Inari,
   Dotonbori, Yoshino, Shizuoka y Himeji llevaban meses sin melodía.
5. **Ninguna terminaba en casa**: el segundo grado deja la frase en el aire;
   bonito en una, indistinguible en diecinueve.

Medidas con la misma regla que deben pasar las nuevas (tabla de distancias,
más abajo), entre las diecinueve que sonaban la pareja más cercana está a
0,01 de distancia y la mitad de las parejas abren igual.

**Ese generador no se ha tocado.** Es el lado `legacy` del fusible, y su huella
(`d7918f74`, de `9330ae8`) está fijada en `test/jingles.test.ts`, con los once
silencios: la comparación tiene que hacerse contra lo que tenían los
jugadores, no contra una versión arreglada.

## Las treinta fichas

Generadas desde las partituras (`test/support/jingleCards.ts`):
`test/jingleDocs.test.ts` falla si este documento y el código dejan de
coincidir. El motivo son las diez primeras notas de la voz principal, con las
barras de compás.

<!-- cards:start -->
| # | Estación | Idea | Tonalidad | Tempo · compás · duración | Timbre (voz principal + acompañamiento) | Motivo (arranque de la melodía) |
|---|---|---|---|---|---|---|
| JL01 | Tokyo 東京 | La gran terminal: un carillón de campanas tubulares, una fanfarria con puntillo que sube el acorde de tónica y baja andando. | D mayor | 116 · 4/4 · 8.3 s | **campanas tubulares** + bajo | `D5 A4 D5 F♯5 A5 \| B5 A5 G5 F♯5 E5 …` |
| JL02 | Yokohama 横浜 | El puerto donde nació el jazz japonés: vibráfono con swing que entra a contratiempo sobre un acorde 6/9 — la noria girando. | B♭ mayor | 132 · 4/4 · swing · 7.3 s | **vibráfono** + bajo | `D5 F5 G5 C6 \| A♯5 A5 G5 F5 E5 G5 …` |
| JL03 | Susukino すすきの | Neón bajo la nieve del norte: cristal muy agudo cayendo de tres en tres, como copos delante de un rótulo. Lidio: brilla en vez de resolver. | A lidio | 150 · 6/8 · 6.0 s | **cristal** + colchón (shō) | `E6 D♯6 B5 C♯6 A5 E5 \| D♯6 B5 F♯5 B5 …` |
| JL04 | Nishiki 錦 | La cocina de Kioto: un cuchillo sobre la tabla y una marimba que salta con el puntillo de una canción de mercado. | G yo (陽) | 138 · 4/4 · 7.0 s | **marimba** + hyōshigi, bajo | `G5 D6 D6 E6 D6 C6 A5 \| C6 A5 G5 …` |
| JL05 | Nara 奈良 | La antigua capital: el laúd de corte (biwa) bajo el acorde tenido de un shō. Lento, grave, sin tercera — los ciervos saludan primero. | E yo (陽) | 80 · 4/4 · 9.0 s | **biwa** + colchón (shō) | `E4 B4 C♯5 B4 A4 \| F♯4 A4 B4 C♯5 E5 …` |
| JL06 | Koyasan 高野山 | Monasterios entre cedros: un golpe de la gran campana y un shakuhachi que encuentra su nota desde abajo. Sin compás: una respiración. | A in-sen | 58 · libre · 8.3 s | **shakuhachi** + campana bonshō | `E5 G5 E5 D5 A♯4 A4` |
| JL07 | Kanazawa 金沢 | Callejones de casas de té y pan de oro: un shamisen tras la celosía, con aire entre las frases, y polvo de oro cayendo en los huecos. | D miyako-bushi | 88 · 4/4 · 8.2 s | **shamisen** + glockenspiel | `A5 A♯5 A5 G5 A5 D6 \| A♯5 A5 G5 D♯5 …` |
| JL08 | Takayama 高山 | Pueblo de montaña en día de festival: la flauta de la carroza sobre tambor y gong de mano, en la escala de las canciones de trabajo. | E min’yō | 124 · 4/4 · 7.7 s | **fue (flauta de festival)** + taiko, kane | `B5 D6 E6 D6 B5 A5 B5 \| D6 B5 A5 …` |
| JL09 | Uji 宇治 | Campos de té y un paso a nivel que canta: las dos notas del paso, a un tono, y la celesta que crece de ellas. | C pentatónica mayor (yonanuki) | 108 · 4/4 · 8.9 s | **celesta** + arpa | `A5 G5 A5 G5 A5 G5 D5 \| E5 D5 E5 …` |
| JL10 | Kiyomizu 清水 | «Agua pura»: tres gotas por los tres chorros de la cascada Otowa, sonando como un arpa de agua (suikinkutsu). En tres. | E♭ pentatónica mayor (yonanuki) | 92 · 3/4 · 7.8 s | **suikinkutsu** + arpa | `G6 D♯6 A♯5 \| C6 A♯5 G5 \| F5 G5 A♯5 \| G5 …` |
| JL11 | Shirakawa-go 白川郷 | Tejados de paja que rezan al valle: el armonio de la escuela del pueblo meciendo una nana menor en seis por ocho. | F♯ yonanuki menor | 81 · 6/8 · 8.9 s | **armonio** | `C♯6 A5 G♯5 F♯5 \| G♯5 A5 C♯6 \| D6 C♯6 A5 …` |
| JL12 | Arashiyama 嵐山 | Bambú y río: el shishi-odoshi vuelca y su golpe se acelera solo; después bambú hueco, corta-larga, como cañas chocando al viento. | B min’yō | 116 · 4/4 · 8.3 s | **bambú** + hyōshigi, bajo | `F♯5 D5 B4 \| A4 B4 D5 E5 F♯5 \| D5 E5 …` |
| JL13 | Fukuoka 福岡 | Puestos de ramen junto a la playa a medianoche: city pop en piano eléctrico, la melodía apoyada en un 3-3-2 sobre séptimas mayores. | E mayor | 112 · 4/4 · 6.4 s | **piano eléctrico** + bajo | `G♯5 B5 C♯6 B5 G♯5 F♯5 \| A5 F♯5 E5 D♯5 …` |
| JL14 | Karuizawa 軽井沢 | El bosque donde la ciudad va a respirar: primero el uguisu — una nota larga y un quiebro — y cuerdas en pizzicato que le contestan en lidio. | C lidio | 84 · 4/4 · 8.6 s | **pizzicato** + ocarina, colchón (shō) | `E5 F♯5 G5 \| B5 A5 G5 F♯5 D5 \| E5 G5 …` |
| JL15 | Hiroshima 広島 | Tranvías cruzando un delta: la campana de dos golpes del tranvía ES el motivo — «chin-chin» — y escala abajo. Glockenspiel brillante. | G mayor | 144 · 4/4 · 6.7 s | **glockenspiel** + marimba | `D6 D6 B5 G5 A5 B5 \| C6 C6 A5 F♯5 …` |
| JL16 | Chukagai 中華街 | Farolillos y vapor: un gong de ópera y un salterio (yangqin) corriendo por las teclas negras. | F♯ pentatónica mayor (yonanuki) | 152 · 4/4 · 6.3 s | **yangqin** + gong, bajo | `C♯6 D♯6 F♯6 G♯6 A♯6 G♯6 F♯6 D♯6 \| C♯6 D♯6 …` |
| JL17 | Nagoya 名古屋 | Los delfines dorados del castillo, uno frente a otro: dos coros de metales, uno llama y el otro responde más grave, con oro por encima. | C mayor | 120 · 4/4 · 8.0 s | **metales** + glockenspiel, bajo | `G4 C5 E5 E4 G4 C5 \| D5 C5 B4 A4 …` |
| JL18 | Sendai 仙台 | Luz entre hojas de zelkova: una kalimba en cinco — larga, larga, corta, corta — el paso de quien pasea mirando hacia arriba. | A♭ mayor | 144 · 5/4 · 8.3 s | **kalimba** | `C5 D♯5 F5 G♯5 G5 D♯5 \| C♯5 F5 G5 A♯5 …` |
| JL19 | Fushimi Inari 伏見稲荷 | Mil torii monte arriba: los cascabeles del santuario y el tambor del zorro llamando dos veces — «kon-kon» — en cada puerta, cada una un escalón más alta. | B in-sen | 126 · 4/4 · 7.6 s | **tsuzumi** + suzu, shamisen | `B4 B4 C5 E5 C5 C5 E5 F♯5 \| E5 E5 …` |
| JL20 | Dotonbori 道頓堀 | Pantallas gigantes sobre el canal: un secuenciador en semicorcheas y, al final, la línea cae una octava — el corredor que se mete bajo la ciudad. | F menor natural | 140 · 4/4 · 6.9 s | **sinte «neón»** + bajo | `F5 C6 G♯5 C6 F5 C6 G♯5 C6 F5 C♯6 …` |
| JL21 | Otaru 小樽 | Almacenes del canal, lámparas de vidrio y la ciudad de las cajas de música: un vals en peine metálico con un salto de sexta. | D♭ mayor | 126 · 3/4 · 8.6 s | **caja de música** | `F5 C♯6 C6 \| A♯5 G♯5 \| F♯5 D♯6 C♯6 \| C6 A♯5 …` |
| JL22 | Yoshino 吉野 | Una montaña que florece en cuatro niveles: cuatro células descendentes, cada una empezando más arriba, y luego caen los pétalos. | G pentatónica mayor (yonanuki) | 104 · 4/4 · 9.2 s | **koto** + bajo | `G4 E4 D4 A4 G4 E4 \| B4 A4 G4 D5 …` |
| JL23 | Shizuoka 静岡 | El Fuji sobre los tejados: una ocarina que dibuja la montaña — sube una ladera hasta la cima y baja por la otra — sobre un arpa. | F pentatónica mayor (yonanuki) | 108 · 4/4 · 8.9 s | **ocarina** + arpa | `F5 G5 A5 C6 \| D6 C6 A5 \| G5 A5 C6 …` |
| JL24 | Kawasaki 川崎 | Fábricas convertidas en torres de cristal: un pistón de acero golpeado, grave-agudo, cuya nota alta va subiendo hasta abrirse. | E dórico | 132 · 4/4 · 7.3 s | **acero golpeado** + bajo | `E5 B5 E5 B5 E5 C♯6 B5 \| E5 B5 E5 …` |
| JL25 | Kamakura 鎌倉 | El Gran Buda y el mar detrás del andén: oleaje, seis notas en un cuenco (rin) y la campana del templo para cerrar. Sin compás. | C yo (陽) | 66 · libre · 8.2 s | **cuenco rin** + oleaje, campana bonshō | `C5 G5 A5 F5 D5 C5` |
| JL26 | Enoshima 江の島 | El faro al final del puente: una barcarola de arpa, cada compás una ola, la lámpara girando una vez por compás — y la séptima menor de una canción isleña. | A mixolidio | 96 · 6/8 · 9.4 s | **arpa** + glockenspiel, bajo | `E5 A5 C♯6 E6 C♯6 \| D6 B5 G5 B5 E5 …` |
| JL27 | Himeji 姫路 | La garza blanca: un violín de arco (kokyū) ya en el aire sobre una nota larga, que cae en tresillos y remonta, sobre un koto. | B♭ yo (陽) | 108 · 4/4 · 8.9 s | **kokyū** + koto | `F5 D♯5 C5 A♯4 G4 \| A♯4 C5 D♯5 F5 G5 …` |
| JL28 | Kobe 神戸 | El barrio extranjero sobre el puerto: un vals musette, a uno, girando sobre sí mismo como las luces colina arriba. | E♭ mayor | 168 · 3/4 · 8.6 s | **acordeón musette** + bajo | `G5 G♯5 G5 F5 G5 \| A♯5 G5 \| G♯5 A♯5 G♯5 …` |
| JL29 | Shinsekai 新世界 | Brochetas y farolillos bajo la torre: la onda cuadrada del viejo salón recreativo, arrastrando una escala de enka con un guiño arriba. | A yonanuki menor | 112 · 4/4 · swing · 8.6 s | **onda cuadrada** + bajo | `E5 F5 E5 C5 A4 E5 \| B4 C5 E5 A5 …` |
| JL30 | Ginza 銀座 | Escaparates y las orquestas de baile de los años treinta: un clarinete de paseo, cada paso adornado desde el semitono inferior. | G mayor | 92 · 4/4 · 7.8 s | **clarinete** + bajo | `B4 A♯4 B4 D5 G5 E5 \| D5 C♯5 D5 B4 …` |
<!-- cards:end -->

Cómo están compuestas:

- **El instrumento es la primera seña.** Ninguna voz principal se repite: hay
  treinta, de un catálogo de treinta y nueve, y el acompañamiento (un gong,
  una tabla de cocina, oleaje, cascabeles) ya suena en los dos primeros
  segundos.
- **El modo dice dónde estás.** Las escalas japonesas para lo antiguo (in-sen
  en Koyasan, miyako-bushi en Kanazawa, yo en Nara, min'yō —la de las
  canciones de trabajo— en el festival de Takayama); las pentatónicas yonanuki
  para lo popular y lo rural; un modo occidental cuando el lugar pide un color
  concreto (el lidio que brilla sin resolver en Susukino, el dórico del acero
  en Kawasaki); y el mayor para las ciudades y los puertos.
- **El ritmo es la segunda seña.** Además del 4/4: valses en 3/4, mecidos en
  6/8, un 5/4 (Sendai), dos con swing (Yokohama y Shinsekai) y dos sin compás
  (Koyasan y Kamakura respiran, no marcan pulso).
- **La idea sale del lugar, no de una canción**: el «chin-chin» del tranvía de
  Hiroshima es el motivo; el paso a nivel de Uji da sus dos notas; los tres
  chorros de Otowa son tres gotas en Kiyomizu; el zorro llama dos veces en
  cada torii de Fushimi Inari.
- **Termina en casa**: la última nota de la melodía es la tónica, larga, sobre
  la tónica en el bajo. El test lo exige a las treinta.
- **Originales.** Ninguna se escribió a partir de una melodía real de estación,
  ni de JR ni de ninguna otra compañía, ni de una canción conocida. Las
  partituras no nombran ninguna marca (también lo comprueba un test).

## Cómo se mide que no se parezcan

Nadie en esta cadena puede oír, y «a mí me suenan distintas» es justo lo que
dejó once estaciones mudas durante meses. Así que la diferencia es un número:
`test/support/jingleDistance.ts` compara las 435 parejas como lo haría un
oyente, con dos distancias entre 0 (igual) y 1 (nada en común):

- **`tune`**, ciega al timbre: lo que quedaría si las treinta se tocaran en el
  mismo piano. Mezcla contorno (los saltos, en cualquier tonalidad, 34 %),
  ritmo en segundos (16 %) y como patrón (14 %), modo (12 %), velocidad de
  notas (8 %), registro (7 %), compás (7 %) y tonalidad (2 %: casi nadie tiene
  oído absoluto).
- **`sound`**, con el timbre: añade la voz principal y lo que suena debajo.

Las dos se miden sobre el jingle entero y sobre **sus dos primeros segundos**,
porque una estación se reconoce antes de que acabe la melodía. Los umbrales de
`test/jingles.test.ts`:

| Prueba | Umbral |
|---|---|
| Ninguna pareja, como melodía (`tune`, entero) | ≥ 0,33 |
| Ninguna pareja, como sonido (`sound`, entero) | ≥ 0,38 |
| Ninguna pareja en los primeros 2 s, como melodía | ≥ 0,32 |
| Ninguna pareja en los primeros 2 s, como sonido | ≥ 0,38 |
| Figura común (mismos saltos y mismo ritmo, notas seguidas) | ≤ 5 notas |
| Mismo gesto de arranque (cuatro primeras notas) | ninguno |
| Misma voz principal | ninguna |

Los umbrales están un poco por debajo de la pareja más cercana de hoy: una
partitura nueva, o un retoque, que se acerque a otra estación hace fallar el
test y lo nombra. Hoy:

<!-- distances:start -->
| Distancia (0 = igual, 1 = nada en común) | Ahora: la pareja más cercana de 435 | Ahora: mediana | Antes: la más cercana de 171 | Antes: mediana |
|---|---|---|---|---|
| Melodía entera, sin timbre | **0,34** (Uji ~ Yoshino) | 0,56 | 0,01 | 0,47 |
| Melodía entera, con timbre | **0,41** (Tokyo ~ Uji) | 0,60 | 0,01 | 0,33 |
| Primeros 2 s, sin timbre | **0,34** (Fukuoka ~ Sendai) | 0,61 | 0,01 | 0,43 |
| Primeros 2 s, con timbre | **0,41** (Kobe ~ Ginza) | 0,68 | 0,01 | 0,26 |
| Figura común más larga (notas seguidas con los mismos saltos y el mismo ritmo) | **5** (Susukino ~ Takayama) | — | 10 | 24 parejas comparten más de 5 |
<!-- distances:end -->

Para que el número signifique algo, el mismo archivo prueba que **la regla
tiene dientes**: las melodías publicadas la suspenden (una pareja de cada cinco
demasiado cerca como melodía, más de la mitad abren igual, las tres idénticas
salen idénticas) y **un disfraz no la engaña** (un jingle transpuesto, un 10 %
más rápido y en otro instrumento sigue contando como ese jingle). Además:

- **Variedad del conjunto**: al menos cinco compases, nueve modos, diez
  tónicas, ocho familias de instrumento, y tempos de 70 o menos a 150 o más.
- **Un detector de citas**: ningún jingle puede llevar seis notas seguidas con
  los saltos del arranque de una melodía que todo el mundo conoce (Sakura
  Sakura, Furusato, Hotaru no Hikari, Kōjō no Tsuki, el carrito del ramen,
  los cuartos de Westminster…). Es un cable trampa, no una prueba de
  originalidad: saltó tres veces mientras se componían.
- **`?seed=` no cambia ni una nota**: el test carga una copia nueva de los
  módulos con tres mundos distintos en la barra de direcciones y compara.
  Las partituras no piden ningún número aleatorio (otro test lo hace fallar
  si lo intentan).

## Volumen: calibrado, no a ojo

Treinta instrumentos sintetizados no suenan igual de fuerte con la misma
ganancia: sin calibrar, entre el más flojo y el más fuerte había 15 LU, y en
Nara el laúd quedaba enterrado bajo su propio acorde de shō. El nivel de cada
voz se mide, no se elige:

1. `scripts/audio/measure-jingles.mjs` empaqueta el sintetizador y las
   partituras, abre un Chrome **sin interfaz y silenciado** (`--mute-audio`) y
   renderiza cada jingle en un `OfflineAudioContext` a 48 kHz: nada pasa por
   un altavoz.
2. Mide la sonoridad como la norma de emisión (ITU-R BS.1770: filtro K,
   bloques de 400 ms, umbrales de −70 LUFS y −10 LU) y el pico.
3. **Referencia**: la campana publicada, al mismo volumen 0,4. Primero cada voz
   sola se iguala a la campana (con un tope de pico de 0,75); después cada
   jingle entero se lleva a la referencia moviendo solo su voz principal (sin
   pasar ese tope), y ningún jingle puede picar por encima de 0,9.
4. `--write` reescribe los `level` de `jingleVoices.ts`. El informe queda en
   `docs/rc/rc-0.2.4/jingles-render.json` con una huella de las voces y las
   partituras: si alguien toca una nota o un nivel sin volver a medir,
   `test/jingleLevels.test.ts` falla y dice cómo.

Para volver a medir (puerto libre cualquiera; Chrome sale silenciado):

```bash
node scripts/audio/measure-jingles.mjs 9461 --calibrate --write
```

```bash
node scripts/audio/measure-jingles.mjs 9461 --strict --out docs/rc/rc-0.2.4/jingles-render.json
```

<!-- measurements:start -->
Referencia: la melodía publicada (campana a 0,4) mide **-17.43 LUFS** de media y pica a 0.79.

| Estación | LUFS | Δ ref. (LU) | Pico | Melodía sola vs. todo (LU) | Primeros 2 s vs. todo (LU) | Centroide (Hz) | Cola (s) | Montaje (ms, escritorio) |
|---|---|---|---|---|---|---|---|---|
| tokyo | -17.42 | +0.01 | 0.50 | −0.46 | −0.41 | 1510 | 0.00 | 1.4 |
| yokohama | -17.42 | +0.01 | 0.56 | −1.05 | −0.71 | 726 | 0.54 | 2.0 |
| susukino | -17.43 | 0.00 | 0.45 | −0.35 | +0.90 | 807 | 0.53 | 1.8 |
| nishiki | -17.40 | +0.03 | 0.80 | −1.45 | −0.06 | 1130 | 0.00 | 3.2 |
| nara | -18.29 | −0.86 | 0.77 | −0.51 | +0.57 | 1105 | 0.41 | 2.7 |
| koyasan | -17.43 | 0.00 | 0.36 | −0.22 | +0.05 | 568 | 0.57 | 0.9 |
| kanazawa | -17.48 | −0.05 | 0.83 | +0.51 | +0.59 | 2333 | 0.00 | 1.8 |
| takayama | -17.40 | +0.03 | 0.65 | −1.85 | +0.78 | 790 | 0.01 | 3.1 |
| uji | -17.43 | 0.00 | 0.55 | −0.29 | +0.65 | 732 | 0.00 | 1.5 |
| kiyomizu | -17.40 | +0.03 | 0.58 | −0.24 | +0.64 | 895 | 0.00 | 1.0 |
| shirakawa-go | -17.42 | +0.01 | 0.28 | −1.06 | +0.05 | 1072 | 0.04 | 1.7 |
| arashiyama | -17.44 | −0.01 | 0.89 | −0.41 | −1.69 | 615 | 0.00 | 2.2 |
| fukuoka | -17.42 | +0.01 | 0.64 | −1.54 | +0.01 | 718 | 0.42 | 2.1 |
| karuizawa | -17.44 | −0.01 | 0.66 | +1.23 | −0.25 | 755 | 0.42 | 1.9 |
| hiroshima | -17.43 | 0.00 | 0.48 | −0.36 | +0.32 | 1006 | 0.00 | 1.7 |
| chukagai | -17.42 | +0.01 | 0.73 | −0.77 | +1.00 | 1562 | 0.27 | 2.4 |
| nagoya | -17.43 | 0.00 | 0.44 | −0.42 | +0.18 | 832 | 0.01 | 2.1 |
| sendai | -17.42 | +0.01 | 0.66 | −0.79 | −0.33 | 776 | 0.00 | 1.6 |
| fushimi-inari | -17.43 | 0.00 | 0.85 | −0.55 | +0.64 | 880 | 0.00 | 2.8 |
| dotonbori | -17.38 | +0.04 | 0.71 | −1.95 | +1.07 | 931 | 0.00 | 3.1 |
| otaru | -17.43 | 0.00 | 0.47 | 0.00 | +0.44 | 907 | 0.50 | 1.6 |
| yoshino | -17.40 | +0.03 | 0.70 | −0.87 | −0.01 | 613 | 0.00 | 1.9 |
| shizuoka | -17.42 | +0.01 | 0.40 | −1.05 | +0.09 | 758 | 0.00 | 1.4 |
| kawasaki | -17.42 | +0.01 | 0.62 | −0.56 | +0.36 | 923 | 0.00 | 1.4 |
| kamakura | -17.43 | 0.00 | 0.55 | +0.22 | −0.53 | 700 | 0.83 | 0.6 |
| enoshima | -17.43 | 0.00 | 0.58 | −0.41 | +0.38 | 1014 | 0.00 | 1.5 |
| himeji | -17.42 | +0.01 | 0.38 | −0.37 | +0.22 | 850 | 0.02 | 2.5 |
| kobe | -17.43 | 0.00 | 0.39 | −0.81 | −0.29 | 1505 | 0.02 | 2.8 |
| shinsekai | -17.43 | 0.00 | 0.50 | −0.74 | −0.13 | 980 | 0.00 | 1.6 |
| ginza | -17.42 | +0.01 | 0.49 | −0.77 | +0.16 | 529 | 0.02 | 2.8 |
<!-- measurements:end -->

«Melodía sola vs. todo»: cuánto más flojo suena la voz principal sin su
acompañamiento; el test exige que no baje de −3 LU, para que ningún jingle sea
un acompañamiento con melodía de adorno.

## El fusible `?jingles=legacy`

Declarado como los demás en `src/game/gfxFlags.ts` (`GfxFlags.jingles`,
`GFX_DEFAULTS`, `parseGfxFlags`): por defecto `on`; `?jingles=legacy` devuelve
el generador publicado tal cual, con sus once silencios; cualquier otro valor
es el lado por defecto. Vale para cualquiera, se lee una vez y viaja en la
cabecera del PerfLog como `jingles=legacy`. No es gráfico, pero vive ahí por lo
mismo que los demás: una lista, un analizador y un sitio en el informe.

## Coste

- **Nada por frame.** Una pasada entera se monta de una vez en el reloj de
  audio al abrir puertas, y otra en cada vuelta del bucle.
- Montarla cuesta como mucho unos 3 ms en el escritorio de medida (columna
  «Montaje»); un teléfono será más lento y nadie lo ha medido todavía.
- Ningún fichero nuevo que descargar ni precachear. En el build de Pages, las
  treinta partituras, las voces, el sintetizador y la pantalla de tester
  suman **+30 kB de JavaScript (+8,8 kB comprimido) y +1,6 kB de CSS
  (+0,25 kB)**, medido el 2026-12-04 contra `9330ae8`. Treinta clips de audio
  de siete segundos pesarían más de un megabyte.

## Revisión independiente

Cinco revisiones independientes —un escéptico encargado de demostrar que dos
jingles se confunden, un ingeniero de Web Audio, un compositor de melodías de
estación que vigila originalidad y derechos, la corrección del código y las
reglas de publicación—, y cada hallazgo atacado después por un verificador
que intenta refutarlo. En curso al escribir esto; el resultado se añade aquí.

## Límites: lo que no está comprobado

- **Nadie los ha oído por un altavoz.** Todo lo de arriba es lectura de
  partituras y medida de búferes renderizados en silencio. Gusto, timbre real
  en un iPhone y si de verdad se reconocen con los ojos cerrados: eso solo lo
  dice Rubén escuchándolos.
- **Ninguna prueba en teléfono**: ni el coste de montar una pasada, ni cómo
  suenan por el altavoz de un iPhone, que se come casi todo lo que hay por
  debajo de 300 Hz.
- **La originalidad no se puede demostrar por software.** El detector de citas
  y la revisión de un compositor reducen el riesgo; no comparan contra el
  catálogo real de melodías de estación, que no es nuestro para transcribirlo.
- **La métrica de distancia es nuestra**, con pesos razonados, no validados con
  oyentes.
- **El japonés de las pantallas de tester** no lo ha revisado un nativo.
