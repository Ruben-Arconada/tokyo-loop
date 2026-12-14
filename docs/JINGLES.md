# Jingles de estación (発車メロディ)

> Hecho en la rama `rc/jingles` (sobre `0.2.4 · 9330ae8`) y publicado en
> `main` el 2026-12-04 a petición de Rubén (`5873991`); las correcciones de la
> revisión independiente llegaron detrás por el mismo camino. Encargo de Rubén
> (2026-12-04): «que cada estación tenga un jingle único e increíble y
> diferenciado de los demás, es parte esencial de la ambientación del juego y
> al igual que en Japón servirá para diferenciar estaciones».

## Ampliación local 0.5.0

Las 47 estaciones tienen su propia melodía de salida y su propio instrumento
solista. Dieciséis lugares conservan su partitura. Los otros 31 reciben
composiciones y arreglos para la nueva línea. Cuando el paisaje se conserva,
algún motivo viaja con él. El paso a nivel ahora se oye en Ureshino y la
caja de música, junto al canal de Kurashiki. Los dos golpes de bambú de
Utsunomiya se contestan en estéreo. En Ginzan Onsen un piano de fieltro
deja espacio entre las frases.

La partitura vive en `src/data/jingles.ts`. El motor Web Audio la sintetiza
al abrir puertas. Los 17 timbres nuevos usan el mismo motor y se calibran
sin cambiar los niveles de los 39 instrumentos anteriores. La gramola de
desarrollo y los andenes usan la misma partitura.

Una pasada dura de 5,6 a 9,8 segundos. El bucle deja 0,8 s de respiro entre
pasadas. Al avisar del cierre, o al cerrar, la frase en curso sigue sonando
hasta el final.

Al **saltar a otra estación** («Ir a una estación», y las sondas), la pasada
que está sonando se apaga en 0,3 s: no viaja con el tren hasta el punto de
llegada. Antes no se cortaba, y además la hoja de estaciones quitaba la pausa
*antes* de saltar, de modo que si se había leído la lista un rato se oía una
pasada entera nueva de la estación que se dejaba, ya en la otra; ahora salta
primero.

## Cómo escucharlos

1. Abre el servidor local de desarrollo con `?tester=1`.
2. Elige la cámara exterior, fuera de un túnel.
3. Ve a **Pausa → Rendimiento → «🎵 Jingles de estación (escuchar los 47)»**.
4. Cada fila permite probar la partitura o el generador antiguo. En las
   estaciones de estreno, «Antes» simula qué habría tocado ese generador
   con el identificador de hoy. Si sale «mudo», no hay campana que comparar.
5. «Todas seguidas» sigue el orden de la vuelta, con 1,3 s entre pasadas.
   «Parar» corta la reproducción.

Se oyen al nivel y por el camino del andén (volumen 0,4, la misma
reverberación), con el juego en pausa detrás; si el jingle del andén seguía
sonando al abrir la pausa, el primer toque lo corta. **Para juzgar timbres,
escúchalos con la cámara fuera de la cabina y fuera de un túnel**: ese camino
es el del jugador en ese momento, y en cabina pasa por su filtro (los agudos,
apagados: −9 dB a 5,6 kHz, −14 dB a 7 kHz, justo donde viven el suzu, el
glockenspiel y la caja de música; solo en la parte seca, porque la
reverberación llega sin filtro) y en un túnel por su eco largo. (Hasta la
subida del 4 de diciembre (`e00712b`) incluida, una partida que empezaba en
cabina —la vista por defecto— oía todo sin ese filtro hasta el primer cambio
de vista: la cámara se lo decía al motor antes del primer toque, cuando aún
no había audio, y el aviso se perdía. Ahora el motor lo recuerda y construye
el filtro ya cerrado.) Si la pantalla debe oír siempre el andén limpio es una
pregunta para Rubén. La gramola solo se incluye en desarrollo: `test/buildFlavours.test.ts` lo comprueba en cada `npm test`
(ni la pantalla, ni su botón, ni sus textos; sus reglas CSS sí viajan, inertes
sin el marcado, como las de las herramientas de rendimiento).

En juego, **`?jingles=legacy`** activa el generador de campanas original.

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
| JL04 | Nishiki | 6 | Mi | 4,5 s | C♯5 G♯4 E4 F♯4 B4 C♯5 · G♯4 B4 F♯4 |
| JL05 | Nara | 5 | Sol | 4,0 s | G4 B4 D5 E5 D5 E5 · F♯5 D5 B4 A4 |
| JL06 | Koyasan | 5 | — | 4,1 s | **mudo** |
| JL07 | Kanazawa | 3 | Fa | 5,0 s | F4 G4 A4 D5 A4 C5 D5 · A4 F4 G4 |
| JL08 | Takayama | 4 | — | 5,3 s | **mudo** |
| JL09 | Uji | 5 | Do | 4,1 s | C4 E4 G4 A4 G4 A4 · B4 G4 E4 D4 |
| JL10 | Kiyomizu | 2 | — | 4,8 s | **mudo** |
| JL11 | Shirakawa-go | 5 | Sol | 4,1 s | **idéntica a Nara** |
| JL12 | Arashiyama | 5 | Mi | 4,1 s | E4 G♯4 B4 C♯5 B4 C♯5 · D♯5 B4 G♯4 F♯4 |
| JL13 | Fukuoka | 3 | — | 5,0 s | **mudo** |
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
0,01 de distancia y 40 de las 171 parejas abren igual como melodía (una de cada
cuatro; por el sonido, las 171, con una sola campana).

**Ese generador no se ha tocado.** Es el lado `legacy` del fusible, y su huella
(`d7918f74`, de `9330ae8`) está fijada en `test/jingles.test.ts`, con los once
silencios: la comparación tiene que hacerse contra lo que tenían los
jugadores, no contra una versión arreglada.

## Las 47 fichas

Las fichas y la gramola siguen el orden actual del recorrido. Cada melodía
acompaña a su ciudad (`placeId`) aunque cambie su número JL. El inventario
anterior y las mediciones de audio conservan el orden en que se registraron.

`test/support/jingleCards.ts` genera las fichas a partir de las partituras.
`test/jingleDocs.test.ts` comprueba que cada ciudad tenga su propia ficha y
que el documento coincida con el código. El motivo recoge las diez primeras
notas de la voz principal con las barras de compás.

<!-- cards:start -->
| # | Estación | Idea | Tonalidad | Tempo · compás · duración | Timbre (voz principal + acompañamiento) | Motivo (arranque de la melodía) |
|---|---|---|---|---|---|---|
| JL01 | Nagoya 名古屋 | Los delfines dorados del castillo, uno frente a otro: dos coros de metales, uno llama y el otro responde más grave, con oro por encima. | C mayor | 120 · 4/4 · 8.0 s | **metales** + glockenspiel, bajo | `G4 C5 E5 E4 G4 C5 \| D5 C5 B4 A4 …` |
| JL02 | Himeji 姫路 | La garza blanca: un violín de arco (kokyū) ya en el aire sobre una nota larga, que cae en tresillos y remonta, sobre un koto. | B♭ yo (陽) | 108 · 4/4 · 8.9 s | **kokyū** + koto | `F5 E♭5 C5 B♭4 G4 \| B♭4 C5 E♭5 F5 G5 …` |
| JL03 | Susukino すすきの | Neón bajo la nieve del norte: cristal muy agudo — tres copos que caen delante de un rótulo y se posan, otra vez un escalón más abajo, una ráfaga que sube y el primer copo de nuevo. Lidio: brilla en vez de resolver. | A lidio | 150 · 6/8 · 6.0 s | **cristal** + colchón (shō) | `E6 D♯6 B5 C♯6 \| D♯6 C♯6 A5 B5 \| E5 A5 …` |
| JL04 | Nishiki 錦 | La cocina de Kioto: un cuchillo sobre la tabla y una marimba que salta con el puntillo de una canción de mercado. | G yo (陽) | 138 · 4/4 · 7.0 s | **marimba** + hyōshigi, bajo | `G5 D6 D6 E6 D6 C6 A5 \| C6 A5 G5 …` |
| JL05 | Nara 奈良 | La antigua capital: el laúd de corte (biwa) bajo el acorde tenido de un shō. Lento, grave, sin tercera — los ciervos saludan primero. | E yo (陽) | 80 · 4/4 · 9.0 s | **biwa** + colchón (shō) | `E4 B4 C♯5 B4 A4 \| F♯4 A4 B4 C♯5 E5 …` |
| JL06 | Koyasan 高野山 | Monasterios entre cedros: un golpe de la gran campana y un shakuhachi que encuentra su nota desde abajo. Sin compás: una respiración. | A in-sen | 58 · libre · 8.3 s | **shakuhachi** + campana bonshō | `E5 G5 E5 D5 B♭4 A4` |
| JL07 | Kanazawa 金沢 | Callejones de casas de té y pan de oro: un shamisen tras la celosía, con aire entre las frases, y polvo de oro cayendo en los huecos. | D miyako-bushi | 88 · 4/4 · 8.2 s | **shamisen** + glockenspiel | `A5 B♭5 A5 G5 A5 D6 \| B♭5 A5 G5 E♭5 …` |
| JL08 | Takayama 高山 | Pueblo de montaña en día de festival: la flauta de la carroza sobre tambor y gong de mano, en la escala de las canciones de trabajo. | E min’yō | 124 · 4/4 · 7.7 s | **fue (flauta de festival)** + taiko, kane | `B5 D6 E6 D6 B5 A5 B5 \| D6 B5 A5 …` |
| JL09 | Ureshino 嬉野 | A través del té. La celesta imita el paso a nivel en dos notas y abre el último surco hasta una octava más arriba. | C pentatónica mayor (yonanuki) | 114 · 4/4 · 8.4 s | **celesta** + arpa | `A5 G5 A5 G5 A5 D5 \| E5 D5 C5 G5 …` |
| JL10 | Yasugi 安来 | Las piedras del templo. Una gota cae de peldaño en peldaño y la última suena a la sombra del arce. | E♭ yo (陽) | 84 · 3/4 · 8.6 s | **suikinkutsu** + colchón (shō) | `C6 B♭5 A♭5 \| F6 B♭5 F5 \| A♭5 B♭5 C6 F5 …` |
| JL11 | Gokayama 五箇山 | Nieve sobre la escuela. El armonio deja que el primer tejado responda al segundo, a media voz. | F♯ yonanuki menor | 86 · 6/8 · 8.4 s | **armonio** | `C♯6 A5 G♯5 F♯5 \| D6 C♯6 A5 \| G♯5 F♯5 C♯5 …` |
| JL12 | Kochi 高知 | El último tranvía del río. El acordeón hace una breve parada en cada curva y vuelve con tres notas más ligeras. | E♭ mixolidio | 136 · 3/4 · 6.6 s | **acordeón musette** + bajo, kane | `G5 E♭5 F5 G5 D♭5 \| C5 G5 \| B♭5 A♭5 D♭6 …` |
| JL13 | Fukuoka 福岡 | Puestos de ramen junto a la playa a medianoche: city pop en piano eléctrico, la melodía apoyada en un 3-3-2 sobre séptimas mayores. | E mayor | 112 · 4/4 · 6.4 s | **piano eléctrico** + bajo | `G♯5 B5 C♯6 B5 G♯5 F♯5 \| A5 F♯5 E5 D♯5 …` |
| JL14 | Karuizawa 軽井沢 | El bosque donde la ciudad va a respirar: primero el uguisu — una nota larga y un quiebro — y cuerdas en pizzicato que le contestan en lidio. | C lidio | 84 · 4/4 · 8.6 s | **pizzicato** + ocarina, colchón (shō) | `E5 F♯5 G5 \| B5 A5 G5 F♯5 D5 \| E5 G5 …` |
| JL15 | Hiroshima 広島 | Tranvías cruzando un delta: la campana de dos golpes del tranvía ES el motivo — «chin-chin» — y escala abajo. Glockenspiel brillante. | G mayor | 144 · 4/4 · 6.7 s | **glockenspiel** + marimba | `D6 D6 B5 G5 A5 B5 \| C6 C6 A5 F♯5 …` |
| JL16 | Nagasaki 長崎 | Un farol todavía encendido. Tras el gong, el salterio corre de un lado al otro de la puerta roja. | F♯ pentatónica mayor (yonanuki) | 152 · 4/4 · 6.3 s | **yangqin** + bajo, gong | `C♯6 D♯6 F♯6 G♯6 A♯6 C♯6 G♯6 \| F♯6 D♯6 C♯6 …` |
| JL17 | Tokyo 東京 | La gran terminal: un carillón de campanas tubulares, una fanfarria con puntillo que sube el acorde de tónica y baja andando. | D mayor | 116 · 4/4 · 8.3 s | **campanas tubulares** + bajo | `D5 A4 D5 F♯5 A5 \| B5 A5 G5 F♯5 E5 …` |
| JL18 | Sendai 仙台 | Luz entre hojas de zelkova: una kalimba en cinco — larga, larga, corta, corta, la melodía cojeando junto al bajo — el paso de quien pasea mirando hacia arriba. | A♭ mayor | 144 · 5/4 · 8.3 s | **kalimba** | `C5 E♭5 F5 A♭5 G5 \| D♭5 F5 G5 B♭5 A♭5 …` |
| JL19 | Motonosumi 元乃隅 | Un pórtico más. La mano aprieta las cuerdas del tambor en cada paso y los cascabeles señalan la llegada. | B in-sen | 128 · 4/4 · 7.5 s | **tsuzumi** + shamisen, suzu | `B4 B4 C5 E5 F♯5 E5 \| C5 C5 E5 F♯5 …` |
| JL20 | Dotonbori 道頓堀 | Pantallas gigantes sobre el canal: un secuenciador en semicorcheas y, al final, la línea cae una octava — el corredor que se mete bajo la ciudad. | F menor natural | 140 · 4/4 · 6.9 s | **sinte «neón»** + bajo | `F5 C6 A♭5 C6 F5 C6 A♭5 C6 F5 D♭6 …` |
| JL21 | Beppu 別府 | Un baño de luz. La onda cuadrada sale del túnel en saltitos y se queda un momento arriba, entre burbujas. | A yonanuki menor | 122 · 4/4 · 7.9 s | **onda cuadrada** + bajo | `A4 C5 A5 B4 F5 E5 C5 \| B4 E5 B5 …` |
| JL22 | Hirosaki 弘前 | Flores en el foso. El koto lanza un puñado de pétalos al agua y repite el saludo donde la corriente se los lleva. | G pentatónica mayor (yonanuki) | 104 · 4/4 · 9.2 s | **koto** + bajo, arpa | `G4 E4 D4 A4 G4 E4 \| B4 A4 G4 D5 …` |
| JL23 | Shizuoka 静岡 | El Fuji sobre los tejados: una ocarina que dibuja el cono — una ladera que se empina, un salto a la cima con la misma nota a cada lado, un hombro al bajar — sobre un arpa. | F pentatónica mayor (yonanuki) | 108 · 4/4 · 8.9 s | **ocarina** + arpa | `F5 G5 A5 C6 D6 \| G6 D6 C6 \| A5 C6 …` |
| JL24 | Yokkaichi 四日市 | Luces del turno de noche. Las piezas de acero alternan dos alturas y el último destello se aleja sobre la bahía. | E dórico | 132 · 4/4 · 7.3 s | **acero golpeado** + bajo | `E5 B5 E5 B5 E5 C♯6 B5 \| E5 B5 E5 …` |
| JL25 | Chiba 千葉 | El puerto visto desde arriba. El vibráfono entra a contratiempo y las grúas se contestan en el bajo. | B♭ mayor | 132 · 4/4 · swing · 7.3 s | **vibráfono** + bajo | `D5 F5 G5 C6 \| B♭5 A5 G5 F5 E♭5 G5 …` |
| JL26 | Naha 那覇 | Sal en la ventanilla. Cinco notas de la escala de Ryūkyū en un sanshin y el murmullo del mar entre las respuestas. | A Ryūkyū | 124 · 4/4 · 7.7 s | **sanshin** + arpa, oleaje | `C♯5 D5 E5 C♯5 A4 G♯4 \| A4 D5 G♯5 E5 …` |
| JL27 | Kurashiki 倉敷 | Un barquito de papel. La caja de música lo ve pasar delante de los almacenes y dibuja su reflejo en el último compás. | D♭ mayor | 126 · 3/4 · 8.6 s | **caja de música** | `F5 D♭6 \| C6 B♭5 A♭5 \| G♭5 E♭6 \| D♭6 G♭5 B♭5 …` |
| JL28 | Kamakura 鎌倉 | El Gran Buda y el mar detrás del andén: oleaje, seis notas en un cuenco (rin) y la campana del templo para cerrar. Sin compás. | C yo (陽) | 66 · libre · 8.2 s | **cuenco rin** + oleaje, campana bonshō | `C5 G5 A5 F5 D5 C5` |
| JL29 | Niigata 新潟 | Día de mercado junto al puente. El clarinete da un paso corto antes de cada nota larga y cruza el río sin prisa. | G mayor | 96 · 4/4 · 7.5 s | **clarinete** + bajo | `B4 A♯4 B4 D5 G5 E5 \| D5 C♯5 D5 B4 …` |
| JL30 | Omiya 大宮 | La hora del tren. Tres toques de un piano de juguete siguen al reloj de la calle comercial. El cuarto llega antes. | D♭ lidio | 145 · 6/8 · 6.2 s | **piano de juguete** + pizzicato | `A♭5 A♭5 A♭5 F5 G5 \| E♭5 C6 D♭6 G5 \| A♭5 …` |
| JL31 | Mito 水戸 | El primer ciruelo. Un tarareo asciende una cuarta aumentada y se detiene a mirar la única rama en flor. | F lidio | 74 · 3/4 · 9.7 s | **voz tarareada** + arpa | `F4 B4 G4 \| C5 A4 E5 \| D5 G4 A4 C5 …` |
| JL32 | Utsunomiya 宇都宮 | Dos tallos al viento. Una caña golpea una piedra y el eco de la arboleda se convierte en un diálogo entre los dos lados de la vía. | B min’yō | 116 · 4/4 · 8.3 s | **bambú** + bajo, hyōshigi | `F♯5 D5 B4 \| A4 B4 D5 E5 F♯5 \| D5 E5 …` |
| JL33 | Kusatsu 草津 | Vapor de madrugada. Dos golpes de pala rompen el ritmo de cinco del tambor de lengüetas y se abre un remanso de agua. | E♭ dórico | 92 · 5/4 · 9.8 s | **tambor de lengüetas** + arpa, hyōshigi | `A♭4 E♭5 F5 G♭5 C5 E♭5 \| B♭4 E♭5 F5 D♭5 …` |
| JL34 | Aizu 会津 | El último juguete de la tienda. Una armónica mece al pequeño buey rojo y el bajo responde cuando cierra la persiana. | D menor natural | 124 · 4/4 · 7.7 s | **armónica** + pizzicato | `F4 D5 C5 A4 D5 A4 \| F4 D5 C5 A4 …` |
| JL35 | Ginzan Onsen 銀山温泉 | Te guardé una luz. El piano de la posada saluda dos veces desde el otro lado del río. El acorde final se queda solo con los grillos. | A♭ pentatónica mayor (yonanuki) | 70 · libre · 8.4 s | **piano con fieltro** | `E♭5 C5 F5 E♭5 C5 B♭4 E♭5 A♭4` |
| JL36 | Morioka 盛岡 | Hierro de la mañana. Una campanilla de hierro oscila con la brisa, en grupos de dos que siempre cambian de altura. | B♭ miyako-bushi | 85 · libre · 7.1 s | **campanilla fūrin** + colchón (shō) | `B♭5 F6 B5 E♭6 G♭6 F6 E♭6 B5 B♭5` |
| JL37 | Akita 秋田 | Un bosque de faroles. El brillo metálico de las lámparas sube por parejas sobre un taiko que alterna tres y dos. | B mixolidio | 146 · 5/4 · 6.2 s | **gotas de esmalte (FM)** + bajo, taiko | `D♯5 F♯5 G♯5 A5 B5 F♯5 A5 B5 \| C♯6 B5 …` |
| JL38 | Fukui 福井 | Huellas junto al tren. El tambor da pasos de gigante y una cría se cuela entre dos de ellos para contestar una octava más arriba. | D♭ min’yō | 105 · 4/4 · 6.9 s | **tambor de hendidura** + pizzicato | `D♭4 E5 D♭5 G♭4 A♭4 \| B4 A♭5 G♭5 E5 G♭4 …` |
| JL39 | Kofu 甲府 | Sombra de la parra. La viola sostiene el aire del valle hasta que dos notas de la mandolina caen como uvas maduras. | F♯ dórico | 89 · 3/4 · 8.1 s | **viola con sordina** + mandolina | `A4 C♯5 G♯4 \| D♯5 C♯5 A4 \| B4 G♯4 E4 C♯4 …` |
| JL40 | Otsu 大津 | Vela sobre el lago. El arpa cabecea en cada compás y la quinta cuerda se queda sonando a popa. | F mixolidio | 106 · 6/8 · 8.5 s | **arpa** + bajo, glockenspiel | `C5 F5 A5 C6 A5 \| B♭5 G5 E♭5 G5 C5 …` |
| JL41 | Tottori 鳥取 | La arena que canta. La flauta de Pan se queda en el filo de una duna y desciende a la otra cara contra el viento. | A♭ in-sen | 71 · libre · 7.2 s | **flauta de Pan** + colchón (shō), oleaje | `E♭5 A4 A♭4 D♭5 G♭5 E♭5 A4 A♭4` |
| JL42 | Takamatsu 高松 | Otra ración. Una melódica se atraganta un instante con las primeras notas y el cocinero sigue marcando el tiempo con el cuchillo. | B♭ yo (陽) | 128 · 4/4 · 5.6 s | **melódica** + bajo, hyōshigi | `B♭4 C5 E♭5 C5 B♭4 F5 \| E♭5 F5 G5 F5 …` |
| JL43 | Naruto 鳴門 | El remolino que se deshace. Las cuerdas giran sobre una nota fija, se estrechan en tresillos y desembocan en el mar. | D yonanuki menor | 97 · 3/4 · 7.4 s | **cuerdas de sintetizador** + bajo | `D5 A4 F5 \| D5 B♭4 E5 A4 D5 \| F5 D5 …` |
| JL44 | Matsuyama 松山 | La última toalla. Un órgano de tubos toca tres acordes a media voz antes de cerrar los baños por la noche. | E♭ mayor | 104 · 4/4 · 6.9 s | **órgano de tubos** | `B♭4 G4 E♭5 G4 D5 \| B♭4 A♭4 C5 F4 E♭4 …` |
| JL45 | Kumamoto 熊本 | Una llamada desde la muralla. La trompa salta de piedra en piedra y vuelve a la plaza en cinco pasos iguales. | B lidio | 125 · 5/4 · 7.2 s | **trompa** + pizzicato | `B4 F♯5 F5 G♯5 D♯5 C♯5 \| F♯4 D♯5 C♯5 F5 …` |
| JL46 | Miyazaki 宮崎 | Una postal sin sello. La mandolina se balancea entre palmeras mientras el mar se lleva la respuesta. | A♭ min’yō | 138 · 6/8 · 6.5 s | **mandolina** + arpa, oleaje | `B4 G♭5 E♭5 D♭5 A♭4 \| E♭5 G♭5 A♭5 B5 G♭5 …` |
| JL47 | Kagoshima 鹿児島 | Un billete de vuelta. El saxo del muelle deja sonar el primer intervalo del viaje a Nagoya y el piano eléctrico lo despide. | F♯ mixolidio | 119 · 4/4 · swing · 8.1 s | **saxo alto** + piano eléctrico | `C♯5 F♯5 A♯5 E5 B4 C♯5 \| D♯5 B4 G♯4 E5 …` |
<!-- cards:end -->

### Cómo están compuestas

- **Instrumentos.** Las 47 voces solistas pertenecen a un catálogo de 56
  sonidos. Una misma voz puede acompañar a otra estación.
- **Modo.** El brillo del lidio aparece en Susukino, el dórico en Yokkaichi
  y la escala de Ryūkyū en Naha. Esta última usa los grados 1, 3, 4, 5 y 7
  de la escala mayor, según la [prefectura de Okinawa](https://www.pref.okinawa.jp/kyoiku/kodomo/1002688/1002693.html).
- **Ritmo.** Hay compases de 4/4, 3/4, 6/8 y 5/4. Chiba y Kagoshima llevan
  swing. Koyasan, Kamakura, Ginzan Onsen, Morioka y Tottori se tocan sin
  compás fijo.
- **Final.** La última nota principal es larga y cae en la tónica. El bajo
  coincide con ella salvo en Koyasan, Takayama, Kurashiki y Kamakura, donde
  la nota final resuena sola.
- **Autoría.** Las melodías y arreglos son propios de Japan Loop. No se
  utilizaron grabaciones de estaciones, marcas o canciones ajenas.

## Cómo se mide que no se parezcan

`test/support/jingleDistance.ts` compara las 1.081 parejas con dos distancias.
El cero indica igualdad y el uno, la máxima separación de la métrica.

- **`tune`**, ciega al timbre: lo que quedaría si las 47 se tocaran en el
  mismo piano. Mezcla contorno (los saltos, en cualquier tonalidad, 34 %),
  ritmo en segundos (16 %) y como patrón (14 %), modo (12 %), velocidad de
  notas (8 %), registro (7 %), compás (7 %) y tonalidad (2 %: casi nadie tiene
  oído absoluto).
- **`sound`**, con el timbre: añade la voz principal y lo que suena debajo.

Las dos se miden sobre el jingle entero y sobre **sus dos primeros segundos**,
porque una estación se reconoce antes de que acabe la melodía. Esos dos
segundos son los que se OYEN: si la melodía entra tarde (más de medio
segundo), el arranque es la voz que suena antes que ella —la campana de
Koyasan, el golpeteo del bambú de Utsunomiya, el uguisu de Karuizawa—,
y el test comprueba que son exactamente esas tres. Los umbrales de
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

Los umbrales de 0.2.4 se mantienen en el recorrido ampliado. Son una alarma
de similitud que permite decidir qué escuchar primero. Conviene contrastar
especialmente Ureshino con Hirosaki, la apertura de Fukuoka con la de Naha
y el oleaje de Naha con el de Miyazaki.

<!-- distances:start -->
| Distancia (0 = igual, 1 = nada en común) | Ahora: la pareja más cercana de 1081 | Ahora: mediana | Antes: la más cercana de 171 | Antes: mediana |
|---|---|---|---|---|
| Melodía entera, sin timbre | **0,33** (Ureshino ~ Hirosaki) | 0,60 | 0,01 | 0,41 |
| Melodía entera, con timbre | **0,40** (Ureshino ~ Hirosaki) | 0,64 | 0,01 | 0,29 |
| Primeros 2 s, sin timbre | **0,32** (Fukuoka ~ Naha) | 0,62 | 0,01 | 0,43 |
| Primeros 2 s, con timbre | **0,43** (Naha ~ Miyazaki) | 0,68 | 0,01 | 0,26 |
| Figura común más larga (notas seguidas con los mismos saltos y el mismo ritmo) | **4** (Himeji ~ Takayama) | — | 10 | 24 parejas comparten más de 5 |
<!-- distances:end -->

Para que el número signifique algo, el mismo archivo prueba que **la regla
tiene dientes**: las melodías publicadas la suspenden, y sin contar el
instrumento —que era la misma campana para todas, y eso no es culpa de las
melodías—: 36 de 171 parejas (una de cada cinco) demasiado cerca como
melodía, 40 que abren igual, las tres idénticas salen idénticas y 24 comparten
una frase entera. Cada melodía publicada se mide en la tonalidad que le dio su
generador, no en la de su primera nota. Y **un disfraz no la engaña**: un
jingle transpuesto, un 10 % más rápido y en otro instrumento sigue contando
como ese jingle. Además:

- **Variedad del conjunto**: al menos cinco compases, nueve modos, diez
  tónicas, ocho familias de instrumento, y tempos de 70 o menos a 150 o más.
- **Un detector de citas**: ningún jingle puede llevar seis notas seguidas con
  los saltos del arranque de una melodía que todo el mundo conoce (Sakura
  Sakura, Furusato, Hotaru no Hikari, Kōjō no Tsuki, el carrito del ramen,
  el ciclo entero de los cuartos de Westminster…) ni, comparado por grados de
  la escala en cualquier tonalidad, el del himno nacional. Es un cable trampa,
  no una prueba de originalidad: saltó tres veces mientras se componían, y la
  revisión encontró cuatro parecidos que no veía: el himno en Nishiki y un
  tema de cine en Kobe, que no estaban en su lista, y «My Bonnie» en Otaru y
  «Mary Had a Little Lamb» en Uji, que sí estaban pero se quedaban en cinco
  notas, por debajo del umbral. Se reescribieron los cuatro y el himno entró
  en el detector, comparado por grados: sus pasos sueltos son lugares comunes
  de la pentatónica (Nara y Arashiyama llevan seis seguidos en otros grados y
  con otro ritmo, y están en la lista de escucha).
- **`?seed=` no cambia ni una nota**: el test arranca un proceso nuevo por
  cada mundo (tres semillas en la barra de direcciones) y compara cada nota de
  los 47 jingles, y de las melodías publicadas, con las del mundo por
  defecto. Se comprobó que no es de adorno: una versión trucada que tomaba
  una nota de la semilla del mundo lo hizo fallar. Las partituras no piden
  ningún número aleatorio ni importan nada de fuera (otros dos tests).

## Calibración del volumen

La referencia sigue siendo la misma que en la primera medición. El listado
antiguo de 30 identificadores procede de [la medición de 0.2.4](rc/rc-0.2.4/jingles-render.json).
Se sintetizan de nuevo las 19 campanas audibles. En su día las otras 11
estaciones carecían de sonido.

1. `scripts/audio/measure-jingles.mjs` empaqueta el sintetizador y las
   partituras, abre un Chrome **sin interfaz y silenciado** (`--mute-audio`) y
   renderiza cada jingle en un `OfflineAudioContext` a 48 kHz: nada pasa por
   un altavoz.
2. Mide la sonoridad como la norma de emisión (ITU-R BS.1770: filtro K,
   bloques de 400 ms, umbrales de −70 LUFS y −10 LU) y el pico.
3. La referencia media a volumen 0,4 es de −17,43 LUFS. El margen
   permitido es de 1,5 LU y el pico máximo permitido, 0,9. La diferencia
   entre la melodía más fuerte y la más suave de 0.5.0 mide **1,06 LU**.
   El pico máximo de las 47 pistas es **0,825**.
4. [El informe local](rc/rc-0.5.0/jingles-render.json) guarda una huella
   de las partituras, los instrumentos, el sintetizador y las dos copias
   de la campana de referencia. Los tests fallan si las fuentes cambian
   y se olvida repetir la medición.

Para volver a medir y actualizar las tablas, elige un puerto libre. La opción
`--calibrate --write` recalibra también los timbres antiguos. No hace falta
para medir las composiciones.

```bash
node scripts/audio/measure-jingles.mjs 9461 --strict --out docs/rc/rc-0.5.0/jingles-render.json
UPDATE_JINGLE_DOCS=1 node --experimental-strip-types --test test/jingleDocs.test.ts
node --experimental-strip-types --test test/jingle*.test.ts
```

<!-- measurements:start -->
Referencia: la melodía publicada (campana a 0,4) mide **-17.43 LUFS** de media y pica a 0.79.

| Estación | LUFS | Δ ref. (LU) | Pico | Melodía sola vs. todo (LU) | Primeros 2 s vs. todo (LU) | Centroide (Hz) | Cola (s) | Montaje (ms, escritorio) |
|---|---|---|---|---|---|---|---|---|
| tokyo | -17.42 | +0.01 | 0.50 | −0.46 | −0.41 | 1510 | 0.00 | 1.5 |
| susukino | -17.43 | 0.00 | 0.44 | −0.32 | +1.22 | 879 | 0.53 | 1.7 |
| nishiki | -17.40 | +0.03 | 0.79 | −1.55 | −0.13 | 1103 | 0.00 | 3.0 |
| nara | -18.29 | −0.86 | 0.77 | −0.51 | +0.57 | 1105 | 0.41 | 3.1 |
| koyasan | -17.44 | −0.01 | 0.35 | −0.22 | +0.06 | 568 | 0.57 | 1.2 |
| kanazawa | -17.47 | −0.05 | 0.82 | +0.47 | +0.56 | 2315 | 0.00 | 1.9 |
| takayama | -17.41 | +0.02 | 0.65 | −1.85 | +0.78 | 789 | 0.01 | 3.4 |
| fukuoka | -17.42 | +0.01 | 0.63 | −1.52 | +0.14 | 736 | 0.44 | 2.2 |
| karuizawa | -17.43 | 0.00 | 0.66 | +1.27 | −0.32 | 752 | 0.42 | 1.8 |
| hiroshima | -17.43 | 0.00 | 0.48 | −0.35 | +0.31 | 1008 | 0.00 | 1.6 |
| nagoya | -17.43 | 0.00 | 0.44 | −0.42 | +0.18 | 832 | 0.01 | 2.2 |
| sendai | -17.40 | +0.03 | 0.76 | −0.97 | −0.44 | 770 | 0.00 | 1.4 |
| dotonbori | -17.38 | +0.04 | 0.71 | −1.95 | +1.07 | 931 | 0.00 | 3.0 |
| shizuoka | -17.43 | 0.00 | 0.38 | −1.05 | +0.11 | 821 | 0.00 | 1.6 |
| kamakura | -17.43 | 0.00 | 0.56 | +0.23 | −0.54 | 699 | 0.83 | 0.9 |
| himeji | -17.42 | +0.01 | 0.39 | −0.37 | +0.22 | 850 | 0.02 | 2.7 |
| ureshino | -17.82 | −0.39 | 0.49 | −0.34 | +0.66 | 764 | 0.00 | 1.5 |
| yasugi | -18.08 | −0.65 | 0.44 | +0.25 | +0.12 | 887 | 0.46 | 1.2 |
| gokayama | -17.70 | −0.27 | 0.26 | −0.84 | +0.13 | 1042 | 0.04 | 1.4 |
| kochi | -18.25 | −0.82 | 0.54 | −0.61 | −0.04 | 1112 | 0.01 | 1.9 |
| nagasaki | -18.31 | −0.88 | 0.65 | −0.49 | +1.09 | 1754 | 0.00 | 2.2 |
| motonosumi | -18.44 | −1.01 | 0.74 | −0.29 | +0.17 | 723 | 0.00 | 2.7 |
| beppu | -17.46 | −0.03 | 0.62 | −0.39 | +0.19 | 1092 | 0.00 | 1.4 |
| hirosaki | -17.56 | −0.13 | 0.57 | −0.44 | −0.34 | 666 | 0.00 | 1.9 |
| yokkaichi | -17.88 | −0.45 | 0.54 | −0.37 | +0.57 | 927 | 0.00 | 1.2 |
| chiba | -17.80 | −0.37 | 0.51 | −0.76 | −0.82 | 758 | 0.54 | 1.8 |
| naha | -17.43 | 0.00 | 0.52 | −0.26 | +0.18 | 887 | 0.93 | 3.0 |
| kurashiki | -17.50 | −0.07 | 0.47 | +0.29 | +0.39 | 903 | 0.50 | 1.6 |
| niigata | -17.69 | −0.26 | 0.41 | −0.50 | +0.17 | 558 | 0.03 | 2.7 |
| omiya | -17.54 | −0.11 | 0.69 | −0.42 | +0.45 | 903 | 0.00 | 2.8 |
| mito | -17.78 | −0.35 | 0.36 | −0.10 | +0.02 | 558 | 0.10 | 1.2 |
| utsunomiya | -17.39 | +0.04 | 0.81 | −0.49 | −2.18 | 627 | 0.00 | 2.2 |
| kusatsu | -17.57 | −0.14 | 0.48 | −0.25 | +0.27 | 583 | 0.00 | 1.7 |
| aizu | -17.53 | −0.10 | 0.55 | −0.68 | +0.45 | 488 | 0.05 | 2.4 |
| ginzan-onsen | -17.77 | −0.34 | 0.77 | −0.74 | −0.32 | 539 | 0.00 | 1.6 |
| morioka | -17.78 | −0.35 | 0.48 | +0.12 | +1.03 | 1248 | 0.47 | 1.1 |
| akita | -17.53 | −0.10 | 0.54 | −0.60 | −0.12 | 875 | 0.00 | 1.9 |
| fukui | -17.57 | −0.14 | 0.74 | −0.35 | −1.71 | 520 | 0.00 | 2.1 |
| kofu | -17.73 | −0.30 | 0.34 | −0.09 | +0.14 | 557 | 0.16 | 2.4 |
| otsu | -17.65 | −0.22 | 0.49 | −0.21 | +0.33 | 830 | 0.00 | 1.4 |
| tottori | -17.77 | −0.34 | 0.24 | −0.23 | +0.01 | 586 | 0.83 | 1.8 |
| takamatsu | -17.38 | +0.05 | 0.36 | −0.42 | +0.34 | 801 | 0.00 | 2.4 |
| naruto | -17.56 | −0.13 | 0.36 | −0.11 | −0.20 | 852 | 0.27 | 1.9 |
| matsuyama | -17.57 | −0.14 | 0.30 | −0.57 | +0.19 | 445 | 0.15 | 1.1 |
| kumamoto | -17.55 | −0.12 | 0.34 | −0.26 | +0.11 | 587 | 0.11 | 2.0 |
| miyazaki | -17.55 | −0.12 | 0.50 | −0.26 | −0.38 | 740 | 0.95 | 2.6 |
| kagoshima | -17.52 | −0.09 | 0.32 | −0.18 | +0.41 | 798 | 0.02 | 3.0 |
<!-- measurements:end -->

«Melodía sola vs. todo»: cuánto más flojo suena la voz principal sin su
acompañamiento; el test exige que no baje de −3 LU, para que ningún jingle sea
un acompañamiento con melodía de adorno.

## Coste

El sintetizador programa una pasada completa al abrir puertas. No trabaja
cada fotograma. La media del recorrido es de 179 nodos por pasada, con un
mínimo de 58 en Kamakura y un máximo de 359 en Nishiki. El presupuesto de
420 nodos por pasada y 10 por nota se mantiene.

La primera llamada en el navegador de escritorio llevó 4,3 ms. El peor
tiempo mediano de una estación fue 3,4 ms y la mayor muestra individual,
7,2 ms. Falta medirlo en teléfonos físicos. La sonda `a:jingle` de
`PerfLog` se registra cuando se abren las puertas.

## Archivo de la revisión inicial de 0.2.4

Los apartados restantes documentan la revisión original y sus preguntas de
escucha. Las estaciones y mediciones de ese recorrido son históricas.

Cinco revisiones independientes —un escéptico encargado de demostrar que dos
jingles se confunden, un ingeniero de Web Audio, un compositor de melodías de
estación que vigila originalidad y derechos, la corrección del código y las
reglas de publicación—, y cada hallazgo atacado después por un verificador
que intentó refutarlo. Ninguna encontró nada que impida al juego funcionar;
sus 55 hallazgos (algunos repetidos entre revisiones) se confirmaron, casi
todos rebajados a detalle, y una decena quedaron como preguntas que solo
puede contestar Rubén (abajo). El único marcado como bloqueo era de proceso
—la subida a `main` antes de escucharlos en un teléfono—, y esa subida la
pidió Rubén. Lo que cambió por ellos, publicado detrás de `5873991`:

**Partituras.** Cada cambio vuelve a pasar todas las pruebas de diferencia y
la medida de volumen.

- **Nishiki** recorría siete notas del himno nacional en sus mismos grados
  (mi-sol-mi-re-mi-sol-la): dos notas del compás 2 cambian de orden, y el
  himno entra en el detector de citas.
- **Kobe**, compás 3: bajando —cuatro corcheas y un salto de tercera— se
  acercaba a un tema de cine con derechos vigentes; ahora gira desde abajo.
  Los compases 1-2 y 5-6 repiten ese giro desde arriba: están en la lista de
  escucha, frente al tema.
- **Otaru** abría con el gesto de «My Bonnie» (sexta arriba a una negra con
  puntillo y paso abajo) y **Uji** acababa como «Mary Had a Little Lamb» en
  la pianica de un colegio. Retocados los dos.
- **Susukino** no tenía gancho: ahora tres copos caen y se posan, otra vez un
  escalón más abajo, sube una ráfaga y vuelve el primero.
- **Shizuoka** dibujaba un arco de manual: ahora es el cono, con una ladera
  que se empina, la cima entre dos notas iguales y un hombro al bajar.
- **Sendai** cojeaba solo en el bajo, y un cinco que solo lleva el bajo suena
  a cuatro con un tiempo de más: ahora la melodía cojea con él (3+3+2+2).
- **Fukuoka** aterrizaba con la fundamental contra su propia séptima mayor,
  justo lo que el city pop evita: ahora, sobre un acorde de sexta.
- **Nishiki, Kanazawa, Arashiyama, Fushimi Inari y Shinsekai**: su última
  nota es un golpe corto (marimba, shamisen, bambú, tsuzumi, chip) que se va
  en un cuarto de segundo, y el bajo pulsado ya se había apagado cuando la
  melodía llegaba a casa: «casa» era un clic. Ahora el bajo vuelve a dar la
  tónica con la nota final (en Arashiyama más suave, para no pasar del techo
  de pico). Kawasaki e Hiroshima tienen el bajo igual de apagado, pero su
  última nota resuena (metal, glockenspiel) y aterrizan sobre una tónica
  sola, como las cuatro declaradas.

**Sonido y motor.**

- El piano eléctrico de Fukuoka (FM 1:1) metía un desplazamiento de continua
  en cada nota; un filtro de 20 Hz en esa parte lo quita sin cambiar el
  volumen.
- El lecho de ruido de las notas tenidas (el oleaje de Kamakura) se repetía
  cada segundo: ahora es un búfer de cinco.
- La pasada se programa 0,1 s por delante en vez de 30 ms (ver Coste).
- Pantalla de escucha: un toque PARA de verdad lo que corta (antes seguía
  renderizándose en silencio hasta diez segundos); el jingle del andén que
  sonaba al abrir la pausa se corta con el primer toque; «Cerrar» ya no se
  sale de la pantalla en horizontal; y el aviso de silencio distingue el juego
  silenciado del audio parado por el sistema.

**Pruebas que ahora miran lo que dicen.**

- `?seed=`: antes comparaba módulos ya cargados y no podía ver un cambio de
  semilla; ahora arranca un proceso por mundo, y falla con una versión
  trucada, como debe.
- La huella del volumen cubre el sintetizador y la campana de referencia
  (antes, tocar el sintetizador no obligaba a volver a medir), y es de
  textos, no de números que cada motor redondea a su manera.
- Los primeros 2 s se juzgan por lo que se oye primero; las melodías
  publicadas se miden en su tonalidad real; el detector de citas lleva el
  ciclo entero de Westminster (estaba mal transcrito) y el himno; la búsqueda
  de marcas recorre también la tabla de voces; el grafo de audio falso de los
  tests rechaza lo que rechaza un navegador (una rampa exponencial a cero, un
  `start` doble, un `stop` antes de `start`); la prueba de enrutado distingue
  la vía seca de la de reverberación; y el build de tienda tampoco puede
  llevar el botón de la pantalla de escucha.
- Las fichas escriben los bemoles como bemoles (Yokohama es B♭, no A♯) y
  cuatro ideas se reescribieron para que digan lo que la partitura hace ahora
  (Yokohama es «uno de los puertos donde creció el jazz japonés», no «donde
  nació»: ese título se lo disputan varias ciudades).

**Lo que no se cambió, y por qué.**

- Las parejas cercanas que la métrica deja pasar (Kobe~Ginza, Nara~Yoshino…):
  los verificadores las midieron por encima del umbral; si se parecen, es
  cosa de oído, y van a la lista de escucha.
- La prueba del «mismo gesto de arranque» sigue exacta: una versión tolerante
  marcaba ocho parejas que no se parecen.
- El timbre que compara la métrica sale de las recetas, no del sonido
  renderizado: es una aproximación (el brillo medido en el navegador y el
  estimado coinciden con una correlación de rangos de 0,71).
- Los métodos de audición del motor siguen en el build de tienda como código
  muerto (los métodos de una clase no se podan); la pantalla, su botón y sus
  textos no están.
- Pre-renderizar las pasadas: solo si el iPhone lo pide (ver Coste).
- Lo que queda de los parecidos con el himno y con el tema de cine (Nishiki,
  compás 2; Nara y Arashiyama; Kobe, compases 1-2 y 5-6): retocar partituras
  ya medidas por un parecido que nadie ha oído movería más de lo que arregla.
  Van a la lista de escucha y a la pregunta 3; si se oye, se reescribe y se
  vuelve a medir.

**Segunda revisión, sobre las correcciones.** Cuatro revisores más (el motor
de audio, las pruebas, partituras y documentación, la pantalla de escucha y la
publicación), cada hallazgo con su verificador. Nada bloqueante; lo que
cambió:

- **Saltar de estación** apaga en 0,3 s la pasada que suena, y la hoja de
  estaciones salta antes de quitar la pausa (ver el principio). Venía de
  antes de los jingles, pero con pasadas de hasta diez segundos y treinta
  estaciones con melodía se habría oído mucho más.
- **La línea de estado** de la pantalla de escucha crece con el mensaje: el
  aviso de audio parado, de dos o tres líneas, se imprimía encima de la
  primera fila en vertical. El margen pensado para pantallas bajas ya se
  aplica (lo pisaba otra regla).
- **La campana de referencia y su transcripción se comparan por lo que
  construyen** —cada nodo, onda, frecuencia, paneo, envolvente, arranque,
  parada y conexión— y no por trozos de texto: con trozos, varios retoques de
  la campana del motor pasaban y el volumen se habría calibrado contra una
  campana que el juego ya no toca. Diez campanas trucadas, las diez
  detectadas.
- `?seed=`: el proceso de cada mundo pone la dirección también en `location`
  y en `document`. La prueba de la apertura comprueba que la comparación usa
  de verdad lo que se oye primero (la campana de Koyasan). El build de Pages
  tiene que llevar el botón y el catálogo que el de tienda tiene prohibidos,
  o esa prueba pasaría en vacío tras un cambio de nombre.
- Documentación: el respiro del bucle (0,8 s), dos duraciones de la tabla de
  antes, cuántas parejas abrían igual, los cuatro parecidos de la revisión,
  los números de la pregunta del cierre, la lista de escucha completa y el
  aviso de cámara para escuchar.

### Lista de escucha

Para Rubén, con «Todas seguidas» o fila a fila. Ninguna falla las pruebas;
son las que un número no puede despejar.

- **Kobe → Shinsekai → Ginza**, seguidas en la vuelta: las tres abren con un
  giro de semitono, y Kobe~Ginza es la pareja de arranque más cercana de las
  435.
- **Sendai ~ Shizuoka** y **Takayama ~ Chūkagai**: los arranques más
  cercanos como melodía.
- **Karuizawa ~ Shizuoka**: el uguisu con el que abre Karuizawa es la misma
  voz de silbato que lleva la melodía de Shizuoka.
- **Uji ~ Yoshino** (la melodía entera más cercana), **Hiroshima ~ Kawasaki**
  y **Tokyo ~ Uji** (las más cercanas como sonido).
- **Takayama ~ Hiroshima** y **Tokyo ~ Nagoya**: la segunda y la tercera
  melodía entera más cercanas. Tokyo y Nagoya abren las dos subiendo el
  acorde de tónica: dos fanfarrias.
- **Nara ~ Arashiyama**: la figura común más larga del conjunto (cinco notas
  con los mismos saltos y el mismo ritmo).
- **Nara ~ Yoshino**: dos cuerdas pulsadas japonesas y graves (biwa y koto).
- **Kiyomizu, entre Uji y Otaru**: tres voces de campanita.
- **Chūkagai ~ Dōtonbori**: dos punteos de sintetizador emparentados.
- **Koyasan ~ Kamakura**: las dos sin compás y con la misma gran campana.
- **Kanazawa ~ Kobe**, **Takayama ~ Fukuoka**, **Susukino ~ Hiroshima** y
  **Uji ~ Kawasaki**: segunda fila de cercanía.
- **Tokio**: su campana final suena con la sensible aún vibrando debajo (así
  suenan las campanas sin apagador); hay un final alternativo, de la
  dominante a la tónica, probado y listo si molesta.
- **Yokohama**: el bajo pulsado un tiempo (medio segundo) antes de la nota
  final quizá ya no se oye al aterrizar, y entonces su D5+F5 hace de bajo.
- **Frente a 君が代**, mejor con un oído japonés: **Nishiki**, compás 2,
  conserva cinco notas del himno en sus mismos grados (eran siete), con el
  mismo ritmo con puntillo de antes; **Nara** y **Arashiyama** llevan seis
  pasos seguidos del himno en otros grados y con otro ritmo, que el detector
  no cuenta a propósito.
- **Kobe** entera —sobre todo los compases 1-2 y 5-6, que repiten el giro
  desde arriba con su salto de tercera— frente a la melodía de salida de
  Ebisu (el tema de «El tercer hombre»). El compás 3 ya gira desde abajo.

Sobre el papel, las que menos convencen son la racha Kobe → Shinsekai →
Ginza, Nara~Yoshino y Kiyomizu.

### Preguntas para Rubén

1. **¿Qué pasa al cerrar puertas?** Hoy la pasada en curso termina: unos 3 s
   de media tras un cierre rápido; si se espera al aviso, 6,5 s de media y
   hasta una pasada casi entera (9,3 s en Enoshima), que sigue sonando hasta
   5 s después del cierre automático, con el tren ya saliendo. La
   alternativa es un fundido corto al cerrar, como en un andén de verdad, a
   costa de cortar casi siempre el final «en casa». Es una línea: el mismo
   fundido que ya se usa al saltar de estación.
2. **Sonidos religiosos en el andén.** Kamakura lleva un rin —la campanita
   del altar budista, la de los difuntos; en la tele japonesa su «chīn» es
   también el chiste del fracaso— y cierra con la gran campana del templo;
   Koyasan lleva la gran campana; Fushimi Inari, los cascabeles del
   santuario. ¿Se quedan? Si no, Kamakura necesita una voz nueva (no queda
   ninguna melódica libre). Mejor decidirlo con un revisor japonés.
3. **Originalidad.** El detector de citas y la revisión reducen el riesgo,
   pero nadie que conozca el catálogo real de 発車メロディ las ha escuchado
   buscando parecidos. Las que más se apoyan en un género, y donde un eco
   accidental es más probable: Kobe (vals musette), Ginza (clarinete de los
   años treinta), Fukuoka (city pop), Shinsekai (enka) y Otaru (vals de caja
   de música). Kobe ya se retocó por acercarse a un tema de cine que suena
   como melodía de salida en una estación real; queda oírla entera frente a
   él, y Nishiki, Nara y Arashiyama frente al himno (lista de escucha). Si
   alguna se oye, se reescribe el giro y se vuelve a medir.
4. **El oído y el teléfono son la puerta de verdad**: escuchar las treinta en
   el iPhone con la pantalla de escucha («Antes» para comparar) y grabar una
   vuelta con paradas para ver `a:jingle` (ver Coste).
5. **¿La pantalla de escucha oye el andén o lo que oye el jugador?** Hoy, lo
   que oye el jugador en ese momento: en cabina, con su filtro, y en un
   túnel, con su eco. Darle un camino propio y limpio es poco código;
   mientras tanto, escucha con la cámara fuera (ver «Cómo escucharlos»).

## Límites: lo que no está comprobado

- **Nadie los ha oído por un altavoz.** Todo lo de arriba es lectura de
  partituras y medida de búferes renderizados en silencio. Gusto, timbre real
  en un iPhone y si de verdad se reconocen con los ojos cerrados: eso solo lo
  dice Rubén escuchándolos.
- **Ninguna prueba en teléfono**: ni el coste de montar una pasada, ni cómo
  suenan por el altavoz de un iPhone, que se come casi todo lo que hay por
  debajo de 300 Hz (la gran campana de Koyasan y Kamakura está escrita en La3
  y Do3: por ese altavoz llegará sobre todo su metal).
- **La originalidad no se puede demostrar por software.** El detector de citas
  y la revisión de un compositor reducen el riesgo; no comparan contra el
  catálogo real de melodías de estación, que no es nuestro para transcribirlo.
- **La métrica de distancia es nuestra**, con pesos razonados, no validados con
  oyentes.
- **El japonés de las pantallas de tester** no lo ha revisado un nativo.
