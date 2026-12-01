# Informe de integración — quinta tanda de la release candidate 0.2.4

Fecha: 2026-12-01. Rama `rc-0.2.4`. Lo escribe quien integra, para el panel:
qué ha entrado, qué dijeron las miradas a ciegas sobre el build **integrado**,
qué encontró la revisión de código, qué mide la GPU contra lo publicado
(`ed1fc43`) y con qué valores por defecto se propone publicar.

El acta de esta tanda (`acta-diseno-0.2.4-ronda5.md`) ya decía, firmado por
los siete, que un 40 en la prueba a ciegas no sale de paquetes como estos y
que la estimación honesta era ≈ 26 de mediana, dentro del ruido del
instrumento. Lo que sigue lo confirma: la tanda arregla defectos reales y
mejora dos escenas a la vista; no cambia de escala el salto gráfico.

## 1. Qué hay integrado

| Paquete | Commit | Qué es | Fusibles (posición con la que se publica, §7) |
|---|---|---|---|
| D5-3 | `ac1fadc` | La tabla de ocupación de las parcelas sale del texto del sombreador a una textura de 32×64; y, como cambio declarado, solares con uso (asfalto con plazas, grava), ningún 畑 junto a una parada de ciudad, surcos variados, arrozal con 畦 | `parcelfast` encendido (`?parcelfast=legacy`); `lots` **apagado** (`?lots=on`) |
| D5-2 | `a923e55` | Lo que una fachada sabe una vez se calcula una vez por edificio (`aFacStatic`); balcones de la fila 1 y borde terminado de Susukino (construido); hueco de ventana con carpintería, alféizar, escaparate y toldos (pintado); rótulos con letra | `facstatic`, `facdepth` y `kanbantext` encendidos (`?facstatic=legacy`, `?facdepth=off`, `?kanbantext=off`); el hueco pintado, **apagado y fuera del programa** (`?facreveal=on`, fusible nuevo de `6f43612`) |
| D5-1 | `bd3f05f` → v2 `cd1830a` | Casas de la franja con familias de tejado, aderezo, coches en los solares y ventanas encendidas de noche | **apagados**: `?rowlife=on`, `?rownight=on`, `?rowcars=on` |
| D5-4 | `d2ff647` | 袖看板 con letra, halo y charco de luz; peatones y bicis en las aceras; rumor de calle | encendidos (`?sode=off`, `?street=off`) |
| D5-H | `d7242aa` | El HUD de la vista de cabina **amplia** se coloca alrededor del pupitre (no tapa 戸締, ATS, 次は, al empleado ni el 駅名標); filas de opciones como grupos con nombre (`role=group`, `aria-pressed`) | sin fusible; la vista por defecto no cambia |

Costuras y arreglos del integrador: `69d620e` (todos los carteles colocados
llegan a la fachada; clave `street` en `buildMs`), `3d4b356` (cada fusible lee
sus dos posiciones y dice lo que se dibuja: `lots5` necesita las parcelas
rápidas y `rowNightLit` las casas vestidas), `0623459` (la tabla de ocupación
es mundo en sus dos rutas: `?parcelfast=legacy` da el mismo hash), `e2fad49`
(las rocas de la orilla de Enoshima pasan de casi negro a gris: quince jueces
las leyeron como «una mancha negra en la playa»; ya estaba así en producción).

Ronda de arreglos tras la revisión y la primera mirada (§3 y §4): `21c61a0`
(fachada), `20e167b` (HUD), `cd1830a` (barrio, segunda versión), `6cc9ee2`
(noche y calle), `2d251ed` (costuras: las fachadas se contestan antes del
primer render, el HUD sigue a la lente que el solver da de verdad, los rótulos
conocen todos los balcones que se pueden construir).

Con los diez fusibles apagados la imagen es la publicada: trece poses, 0 px de
diferencia salvo los pasajeros de andén (aleatorios a propósito) y las rocas
de Enoshima.

## 2. La primera puerta, paquete a paquete (mirada independiente sobre su propio build)

La regla 1 del acta: un paquete visible tiene que dar ≥ 13 «a la primera
mirada» en al menos cuatro de las poses que reclama. Ninguno la pasó. (Fuente:
`mirada-tanda5/PAQUETES-tren5.json`, las puertas medidas y los dos revisores
de cada paquete.)

| Paquete | Reclamaba | Midió la mirada independiente | Veredicto de la mirada |
|---|---|---|---|
| D5-1 | ≥ 13–14 en seis poses | tokyo 11 · enoshima 10 · kiyomizu 10,5 · nagoya-noche 12 · takayama 10,5 · kamakura 11 (0 de 13 llegan a 13) | no entra |
| D5-2 | susukino ≥ 15; nagoya, dōtonbori-noche y kamakura ≥ 13 | 14 · 11,5 · 10,3 · 10,7 | no entra (Susukino se queda a un punto) |
| D5-3 (`lots`) | ≥ 13 en cuatro de cinco | cctv 12,5 · nishiki 12 · fukuoka 11,5 · nara 11 · kiyomizu 10,5 | entra solo la optimización |
| D5-4 | dōtonbori-noche ≥ 15; nagoya-noche, susukino, nishiki ≥ 13 | 10,5 · 11 · 12 · 12,5 | no entra |
| D5-H | puerta de Lena (solapes del HUD) | vista amplia: 戸締 100 → 0 %, ATS 55 → 0 % a 640×480; 65 → 0 y 42 → 0 a 667×375 | entra con arreglos |

Los cinco revisores de código dijeron «entra con arreglos» y cada paquete hizo
su vuelta de arreglos antes de integrarse.

## 3. La mirada a ciegas sobre el build integrado, por grupo de fusibles

Como la puerta por paquete no decide qué queda encendido en el conjunto, se
hizo otra cosa: jueces **sin contexto** (tres perfiles: directora de arte,
jugador en el móvil, aficionado japonés al ferrocarril) comparan, pose a pose
y con los lados barajados, el build integrado con todo encendido contra el
mismo build con UN grupo apagado (y contra lo publicado). «Apagado» vale 10.
Resultados y clave: `mirada-tanda5/`.

### 3.1 Primera mirada (antes de los arreglos; 21 jueces)

| Grupo | Prefieren encendido / apagado / igual | Poses con mediana ≥ 13 | Poses **peores** que apagado |
|---|---|---|---|
| Todo, contra lo publicado | 27 / 8 / 4 | 2 de 13 (susukino 14,5 · dōtonbori-noche 14) | **3**: nagoya-día 9,5 · kamakura 9,1 · tokyo-cabina 9,1 |
| Barrio (`rowlife` + `rownight`) | 9 / **15** / 12 | 1 de 12 (nagoya-noche 13) | **5**: kamakura 7,1 · enoshima 7,7 · tokyo-cabina 7,7 · nagoya-día 8,3 · dōtonbori-noche 9,1 |
| Coches (`rowcars`) | 5 / 0 / 25 | 0 de 10 | 0 |
| Fachada (`facdepth` + `kanbantext`) | 14 / 0 / 16 | 1 de 10 (susukino 14) | 0 |
| Solares (`lots`) | 15 / 3 / 18 | 0 de 12 (nishiki 12 · enoshima 12) | 1: tokyo-cctv 9,1 |
| Rótulos (`sode`) | 3 / 0 / 9 | 1 de 4 (dōtonbori-noche 14) | 0 |
| Calle (`street`) | **30 / 0** / 6 | 2 de 12 (enoshima 13 · susukino 13) | 0 |

Lo que dijeron del barrio, que era el problema: «casas blancas con tejado azul
y rojo, más luminosas y legibles; en la otra son gris oscuro y sombrías»,
«gris violáceo apagadas en pleno día, que se leen como sucias», «salen muy
oscuras a pleno sol y parecen subexpuestas». La paleta oscura no era un gusto
del autor: salía de aplicar a las paredes la condición de accesibilidad
(ΔE2000 ≥ 15 frente a las señales también en deután y protán), que deja fuera
todo tono cálido o gris medio. Y de noche, sobre lo publicado: «las casas beis
se ven iluminadas como de día en plena noche».

### 3.2 Segunda mirada (con los arreglos; 18 jueces)

El barrio se rehízo (§5): paredes claras como las publicadas, variedad por
forma y color de tejado, y de noche paredes que caen y ventanas que se
encienden.

| Grupo | Prefieren encendido / apagado / igual | Poses con mediana ≥ 13 | Poses peores que apagado |
|---|---|---|---|
| Todo, contra lo publicado | 30 / 2 / 7 | 2 de 13 (susukino 16 · dōtonbori-noche 15) | 1: nara 9,5 (el agua del arrozal, más gris con `lots`) |
| Todo con `lots=legacy`, contra lo publicado | 31 / 1 / 7 | 3 de 13 (susukino 17 · dōtonbori-noche 14 · nagoya-noche 13) | 0 |
| Barrio v2 | 9 / 5 / 22 | 0 de 12 (nagoya-noche 11,5 · takayama 11) | 2, por medio punto: nagoya-día 9,5 · dōtonbori-noche 9,5 |
| Coches | 4 / 0 / 26 | 0 de 10 (tokyo-cctv 12) | 0 |
| Solares | 16 / 3 / 17 | 0 de 12 (enoshima 12 · nishiki 11,5) | 1: tokyo-cctv 9,5 |
| Calle | 24 / 0 / 9 | 3 de 11 (nishiki 13 · susukino 13 · enoshima 13) | 0 |

Lectura del integrador:

- **El conjunto se prefiere a lo publicado (30 a 2) y ya no hay poses que
  empeoren**, pero el cambio es modesto: mediana 11–11,5 con lo publicado en
  10, y solo dos o tres poses «a la primera mirada». La regla 1 (≥ 13 en
  cuatro poses) no la cumple ni el conjunto.
- Lo que más aporta por lo que cuesta: los escaparates y toldos de Susukino,
  los 袖看板 de Dōtonbori y la gente en las aceras.
- El barrio v2 es neutro de día y suma algo de noche. Los coches casi no se
  ven. Los solares se prefieren 16 a 3 pero no llegan a 13 en ninguna pose.

### 3.3 Tercera mirada: lo que se publica, contra lo publicado (5 jueces)

Las dos primeras se hicieron con el hueco pintado de la fachada encendido, y
ese hueco se publica apagado (§6.2). Para no justificar un valor por defecto
con una imagen que no es la que sale, se repitió sobre el árbol final con sus
valores por defecto (`mirada-tanda5/pares-final/`).

| Prefieren lo nuevo / lo publicado / igual | Mediana | Poses ≥ 13 | Poses peores |
|---|---|---|---|
| **45 / 0 / 20** | 11 | 2 de 13: susukino 15 (5 de 5 a la primera) · dōtonbori-noche 14 (5 de 5) | **0** |

Susukino conserva su 15 sin el hueco pintado: lo que los jueces describen
(«ventanas con marco», «toldos de tienda», «escaparates», «gente en las
aceras») es el borde construido y la calle. El resto: fukuoka 11,5; nishiki,
enoshima, nagoya-noche y tokyo-cabina 11; kamakura y nagoya-día 10,5; nara,
takayama, kiyomizu y el CCTV de Tokio no cambian (10). Cuánto sumaba el hueco
por sí solo nunca se aisló: el grupo «fachada» de la primera mirada apagaba a
la vez lo construido, lo pintado y la letra de los rótulos, y fuera de
Susukino daba 10–11.

Una advertencia sobre esas medianas de 10,5 a 11,5 (Sam, panel de
aceptación): en nishiki, fukuoka, kamakura y tokyo-cabina lo único que cambia
es la gente de las aceras, y la gente se sortea en cada carga. Ese punto de
más es «hay gente», no un cambio fijo del cuadro: otra carga pone a otras
personas en otros sitios. Lo estable son Susukino y Dōtonbori.

## 4. La revisión adversarial del código

Ocho lentes sobre `git diff ed1fc43..HEAD` (suelo, fachada, tejido, barrio,
calle, noche y sonido, HUD, costuras), solo lectura, y **dos escépticos por
cada hallazgo serio** intentando refutarlo. Nueve hallazgos serios, los nueve
confirmados por al menos un escéptico (dos eran el mismo: la tabla del mundo
sin re-capturar), ninguno «bloquea la publicación»; diecisiete menores; ciento
seis comprobaciones que salieron bien.

| # | Qué | Arreglo |
|---|---|---|
| C1 | `?parcelfast=legacy` apagaba `lots` sin decirlo y la cabecera del PerfLog lo daba por encendido | `3d4b356`: el fusible dice lo que se pinta |
| C2 | Un 袖看板 podía quedar dentro de la caja de un balcón (Shinsekai; todos con `?facadefam=off`) | `6cc9ee2` + `2d251ed`: los rótulos conocen un superconjunto de los balcones construidos |
| C3 | Cuatro balcones no pasaban el control de órbita que sí pasó su lote | `21c61a0`: mismo control; salen 4 de 82 |
| C4/C9 | `worldReferences.ts` sin re-capturar | re-capturada al cerrar (§7) |
| C5 | La baja de un peatón se decidía a la altura del ojo: en la cámara exterior desaparecían a la vista | `6cc9ee2`, con test en órbita |
| C6 | 袖看板 atravesados por los cables y crucetas del tendido | `6cc9ee2`: se recortan o se rechazan |
| C7 | Vista amplia a 667×375: la línea de carga y puntuación crecía sin tope y tapaba el velocímetro | `20e167b` |
| C8 | Los peatones miraban un suelo que el terreno no pinta con `?groundtone=off`, en trinchera o con `?parcels=off` | `6cc9ee2` |

De los menores, los que un jugador habría visto: el primer render del juego
salía **sin edificios** (los pools de fachada se retenían un frame mientras se
calculaba su atributo; `21c61a0` + `2d251ed`: se contestan antes de dibujar
nada); con rowlife, una semilla que obligara al cobertizo bajo junto a la
torre de Kamakura lanzaba y **el juego no arrancaba** (`cd1830a`); el rumor de
calle no bajaba detrás del menú de pausa (`6cc9ee2`); un caminante en un tramo
de una sola plaza andaba sin moverse (`6cc9ee2`).

Y lo que vieron los jueces a ciegas y era un defecto: gente de pie «sobre el
agua de los arrozales», «sobre los campos labrados» y «en mitad de las plazas
de un aparcamiento» (`6cc9ee2`: suelo pisable en la plaza y en sus cuatro
vecinas; en un solar marcado se cruza andando, nadie se queda de pie).

**Los cambios del propio integrador** (costuras, fusibles, el hueco compilado
fuera, valores por defecto, tabla del mundo, este informe) pasaron después por
otra revisión con cuatro lentes y dos escépticos por hallazgo
(`mirada-tanda5/REVISION-integrador.json`): ningún defecto de código serio;
dos confirmados, los dos de redacción y calificados «menor» por los
escépticos (un valor por defecto justificado con una mirada hecha con el hueco
encendido — por eso existe la §3.3 — y una cifra de coste mal citada en un
comentario), y quince menores, todos corregidos: los fusibles del barrio dicen
lo que se dibuja (`rowlife` y `rowcars` necesitan la franja, y los coches las
parcelas), la secuencia de re-encaje de la lente es una función que comparten
Game y su test (`refitToHud`), la caché de los rects del HUD es de UN diseño
(amplio o clásico), y hay un test que protege el enganche que se rompió y se
arregló al introducir el `#define`.

## 5. El barrio, segunda versión (`cd1830a`)

La primera mirada lo dejaba apagado por defecto y con él se iba lo único que
había gustado, la noche. Se rehízo con los datos de los jueces delante:

- **De día** las paredes vuelven a la pareja publicada (crema `0xf2ede4` ↔
  gris azulado pálido `0xc8d0d8`), con cuatro revestimientos claros, y la
  variedad sale del tejado: tres formas (切妻, 寄棟, 片流れ) y el color
  publicado que sorteó el paseo (azul, marrón, plata, carbón; en las familias
  old el azul vidriado pasa a 瓦). El 下屋 vuelve a ser fachada con ventanas.
  Las casas de Scenery ya no dependen del fusible.
- **De noche**, con la lámpara, las paredes de las casas vestidas caen de
  valor (uniform, sin programa nuevo, se escribe solo cuando la lámpara
  cambia; en invierno no) y sus ventanas se encienden.
- Kamakura conserva su calle: la línea a la torre quita como mucho dos piezas.
- El fallo de arranque del cobertizo bajo está corregido y cubierto por test.

Tres condiciones del acta quedan **sin efecto para las paredes claras**, y se
declara porque es una decisión tomada con la mirada a ciegas, no un olvido:
la jerarquía de Yui (cara a la vía ≤ balasto + 40), el ΔE ≥ 8 entre cada
pareja de revestimientos de Lena (ahora 3,5–8,4) y la accesibilidad al pie de
la fachada, donde la oclusión de base (×0,62) deja las paredes claras en
ΔE2000 8,65–8,67 frente a la señal más cercana — exactamente lo que ya daba
la paleta publicada (8,65), y así queda escrito en el test como suelo.

Lo que NO consigue: los coches. Hay 324 en el anillo (el tope de 46.000
triángulos de la franja recorta los demás) y en las poses de la prueba casi
no entran en cuadro; solo se ven en el CCTV de Tokio.

## 6. GPU: la regla 6, y un defecto de rendimiento que nadie había visto

**La regla:** la tanda no puede costar más GPU de escritorio que `ed1fc43`.
**Cómo se midió:** el árbol publicado servido desde un worktree en la misma
sesión; **parejas** publicado/tanda una detrás de otra alternando el orden; la
muestra más rápida de cada pose; lo que se compara es la diferencia dentro de
cada pareja. Dos escenas: cabina a mediodía en 11 estaciones (la de la regla)
y cabina a las 22:00 en seis paradas de ciudad, donde las fachadas llenan el
cuadro. Todas las series, también las descartadas, en
`docs/rc/rc-0.2.4/gpu-tanda5.json`.

Aviso sobre el instrumento: a mediodía el Mac no estaba en silencio y la suma
de lo publicado varió hasta un 30 % entre pasadas; de noche se midió con la
máquina tranquila (3–7 %). Con la puerta tal como la escribió el acta (mediana
de la tanda ≤ mediana de lo publicado + su dispersión) pasan todas las
configuraciones, porque esa dispersión es grande: esa lectura aprobaría el
ruido y no se usa.

### 6.1 Antes de decidir (árbol con los arreglos, fusibles en la URL)

| Configuración | Mediodía | Noche, ciudad |
|---|---|---|
| Los diez fusibles apagados | +1,1 % (5 de 10 parejas cuestan más) | **+9,8 % (8 de 8)** |
| Todo encendido | +8,3 % (8 de 12) | +10,6 % (10 de 10) |
| Todo menos los solares | +3,5 % (7 de 12) | +10,6 % (12 de 12) |
| Sin solares, coches ni barrio | +0,1 % (6 de 12) | +8,7 % (12 de 12) |

La columna de la noche no cuadraba: **con todo apagado la tanda costaba un
10 % más que lo publicado**, con los mismos draws y los mismos triángulos.
No era ninguna novedad visible; era algo que corría siempre.

### 6.2 El defecto: una rama sobre un uniform no es gratis

Se bisecó commit a commit (noche, todo apagado): andamiaje −0,5 %, D5-3
+0,8 %, **D5-2 +10,4 % (6 de 6)**. Y dentro del sombreador de fachada, con
experimentos que quitaban un bloque en compilación: sin el texto del rótulo
+9,6 %; sin el bloque del vértice +9,9 %; **sin la «profundidad» del fragmento
+1,4 %**.

El hueco de ventana con su carpintería, el alféizar, el escaparate de planta
baja y los toldos pintados estaban dentro de `if (depthK > 0.0 …)`, y `depthK`
se apagaba con un uniform, como todos los fusibles de la fachada («un solo
programa en las dos posiciones»). La GPU aplana esas ramas y ejecuta los dos
lados: cada píxel de fachada pagaba el hueco con el fusible apagado, y también
encendido en las fachadas lejanas donde el hueco no se dibuja. A mediodía no
se veía porque en las once poses de la regla hay campo y pueblo; en una parada
de ciudad es una décima parte del frame. El recuento a mano del autor («≈ 15
operaciones en muro lejano») y la medida por paquete, que comparaba el árbol
consigo mismo, no podían verlo.

**Arreglo** (`6f43612`): el hueco pintado es un fusible propio,
`?facreveal=on`, que entra en el programa por un `#define` o no entra. Apagado
por defecto: es exactamente el primer recorte que el acta preveía («el hueco
de ventana»). Lo que la mirada a ciegas premió en Susukino es geometría
(`facdepth`: borde terminado, toldos y escaparates modelados, balcones) y se
queda. Medido después, de noche: diez fusibles apagados +3,0 % (5 de 6, una
pareja a +16,7 %); con los valores por defecto −0,9 % (3 de 8); con
`?facreveal=on` **+6,2 % (6 de 6)**, que es lo que de verdad cuesta el hueco.

### 6.3 El árbol final (`0ee8284`, valores por defecto)

| | Diferencia con lo publicado | Parejas en que cuesta más |
|---|---|---|
| Cabina a mediodía, 11 estaciones | +1,0 % (media +0,6 %) | 8 de 14 |
| Cabina a las 22:00, seis paradas de ciudad | **−1,0 %** (media −0,2 %) | **2 de 12** |

En las 66 poses de `__table()`, misma sesión que lo publicado
(`cost-table-tanda5.json`): **draws +0 en las 66**, pase de sombra idéntico,
texturas +0,00 MiB, triángulos entre −3.686 y +1.596 por pose, 155 programas
en los dos árboles (ocho claves distintas: los de fachada, renombrados).

La tanda, con lo que se publica encendido, **no cuesta más GPU de escritorio
que lo publicado**. Lo que cuesta se queda apagado: los solares ≈ +5 % a
mediodía, el barrio ≈ +3 %, el hueco pintado ≈ +6 % en ciudad. Ningún teléfono
ha medido nada de esto.

Las dos optimizaciones (`facstatic`, `parcelfast`): a mediodía no ahorran nada
que este escritorio distinga; **de noche, en ciudad, `facstatic` ahorra unos 3
o 4 puntos** (solo las optimizaciones +6,6 % frente a +9,8 % con todo apagado,
antes del arreglo; después, valores por defecto −0,9 % frente a +3,0 % con
todo apagado). Dos consecuencias que hay que tener presentes (Marco, panel de
aceptación):

- **Apagar los fusibles de la tanda no devuelve el coste de lo publicado.**
  Con los diez apagados la noche en ciudad queda en +3,0 % (5 de 6 parejas, una
  de ellas a +16,7 %): el texto de los rótulos se apaga con un uniform y su
  código sigue en el programa, y `facstatic=legacy` devuelve los bucles del
  vértice. El suelo de coste, si una sonda obliga a bajar, es ese y no
  `ed1fc43`.
- Quedan en la fachada dos fusibles de fragmento por uniform (`kanbantext` y
  el relleno `facadefill`); pasarlos a `#define` como el hueco es lo primero
  de la tanda siguiente en rendimiento.

En la tabla de 66 poses el número de programas vivos en cada pose sale 11 por
debajo de lo publicado; el conjunto al final del barrido es el mismo, 155.
Depende del orden en que se compilan (el pase previo de fachadas adelanta
trabajo) y no se ha investigado más.

## 7. Con qué valores por defecto se propone publicar

| Fusible | Por defecto | Por qué |
|---|---|---|
| `facstatic`, `parcelfast` | encendidos | optimizaciones: la imagen no cambia |
| `facdepth` (lo construido) | encendido | con él y sin el hueco pintado, Susukino da 15 contra lo publicado (§3.3, 5 de 5); nunca peor; GPU igual |
| `kanbantext` | encendido | rótulos con letra; nunca peor |
| `sode` | encendido | Dōtonbori de noche 14 (§3.3); nunca peor |
| `street` | encendido | 30 a 0 y 24 a 0 en las dos primeras miradas; nunca peor |
| `facreveal` (lo pintado) | **apagado, fuera del programa** | +6,2 % de GPU en ciudad (6 de 6 parejas) si se enciende, y +9,8 % con todo apagado mientras fue un uniform; lo que sumaba a la vista nunca se aisló y Susukino no lo necesita |
| `rowlife`, `rownight` | **apagados** | la segunda versión es neutra de día (9 a 5, 22 «igual») y cuesta ≈ +3 %; lo que gusta es la noche (11,5 en Nagoya; 13 en el conjunto sin solares) y va con el aderezo |
| `rowcars` | **apagado** | de las diez poses en que se juzgaron, se ven en una (CCTV de Tokio, 12); sobre los solares legacy nadie los ha juzgado |
| `lots` | **apagado (legacy)** | regla del acta: ≥ 13 en cuatro de cinco poses y no llega en ninguna (mejor 12 en la mirada integrada; 12,5 en la del paquete); es además lo más caro |

«Las parcelas no pasaron la puerta, entra solo la optimización», como mandaba
el acta que se escribiera. Lo mismo vale para el barrio: entra su código, sus
arreglos y sus tests, apagado. Se quedan como estaban dos defectos declarados
de lo publicado que esos paquetes corregían: el 畑 junto a la terminal de
Tokio y la mancha lila del arrozal de Kiyomizu al atardecer; y las casas de la
franja siguen sin ventanas encendidas de noche.

`worldReferences.ts` se re-capturó una vez, sobre este árbol (`0ee8284`): se
mueven la tabla de ocupación del terreno (publicada ahora a la huella en sus
dos rutas), los balcones del tejido y el borde de Susukino, y los 袖看板. Con
`?parcels=off&facdepth=off&sode=off` el mundo da la captura anterior, ocho de
ocho, igual que el árbol publicado con `?parcels=off`.

## 8. Sesión a ciegas 9 — 0.2.3 frente al árbol que se publica

El mismo instrumento de siempre (siete perfiles sin contexto, trece parejas
barajadas contra 0.2.3, «la peor vale 10»; objetivo del acta original: mediana
40), sobre el árbol final. Resultados y clave en `ciego-0.2.4-sesion-9/` y
`ciego-0.2.4-sesion-9-amplia/`.

| | Sesión 8 (`ed1fc43`, publicado) | **Sesión 9 (este árbol)** |
|---|---|---|
| Vista clásica, mediana | 25 | **22** |
| Vista amplia, mediana | 25 (28 en la sesión 7) | **30** |
| Preferencias por lo nuevo | 91 de 91 | 91 de 91 (en las dos vistas) |
| Orden de las horas del día | 0 de 7 y 0 de 7 | Takayama 3 de 7 · Nagoya 0 de 7 |
| Lado del sol en el arranque | 3 de 7 | 6 de 7 |
| Familias de estación en el CCTV (≥ 9 de 12) | 5 de 7 | 3 de 7 |
| Velocidad, familias parado, estaciones del año, noche | 7 de 7 | 7 de 7 |

Por pose, vista clásica (mediana; entre paréntesis la sesión 8): enoshima 30
(30) · tokyo-cctv 30 (30) · dōtonbori-noche 25 (25) · nagoya-noche 25 (25) ·
nagoya-día 25 (30) · **susukino 22 (18)** · tokyo-cabina 22 (25) · fukuoka 20
(20) · nara 20 (25) · kamakura 20 (22) · takayama 18 (20) · nishiki 18 (20) ·
kiyomizu 16 (20).

Lo que dice, sin adornos:

- **La tanda no mueve la mediana.** 22 contra 25 está dentro del ±3 que este
  instrumento varía de una sesión a otra con el mismo árbol, y si algo es más
  bajo. El acta estimó 26 «dentro del ruido»; ni siquiera eso. La única pose
  que sube es la única donde la tanda cambia el cuadro, Susukino (18 → 22).
  Dōtonbori de noche, donde los jueces de la §3.3 dan 14 contra lo publicado,
  aquí se queda en 25: frente a una 0.2.3 mucho más pobre, un rótulo más no
  cambia la magnitud.
- La vista amplia da 30 esta vez (25 y 28 en las dos anteriores): en dos de
  tres sesiones puntúa por encima de la clásica. Sigue siendo la palanca
  medida mayor, y sigue siendo decisión de Rubén tras sus sondas.
- **El «×4» no se alcanza** (×2,2 en clásica, ×3,0 en amplia, esta sesión).
  Etiqueta: ninguna, como hasta ahora.
- Las puertas que no pasaban siguen sin pasar: las horas del día (mañana y
  tarde se confunden) y las familias en el CCTV. El lado del sol, que la tanda
  no toca, sale 6 de 7: es la medida la que se mueve, no el build.

## 9. Lo que queda declarado y lo que solo puede hacer una persona

Declarado, no arreglado:

- De lo publicado, sin cambios: el 畑 junto a la terminal de Tokio y la mancha
  lila del arrozal de Kiyomizu al atardecer (los corregía `lots`, apagado);
  las casas de la franja sin ventanas encendidas de noche (`rownight`,
  apagado); la torre roja de Kamakura tapada por la fila; las horas del día.
- De la tanda: el «se ve» por paquete no lo pasó ninguno; los coches no entran
  en cuadro; tres condiciones del acta quedan sin efecto para las paredes
  claras del barrio (§5); el ALU compilado de fachada y terreno no se midió
  con un compilador fuera de línea (`WEBGL_debug_shaders` devuelve vacío en
  este equipo) — la medida de GPU en parejas ocupa su lugar; la clásica sigue
  tapando 戸締 y ATS con el botón de puertas a 667, 800, 844 y 852 px (previo a
  la tanda: el arreglo va en `framing.ts`); a 800×370 la vista amplia deja un
  4,5 % de la franja de leyendas bajo las fichas.
- El HUD de la vista amplia se midió en Chrome sin muesca; en un iPhone la
  zona segura inferior sube la fila y eso no está medido.

Comprobado sin teléfono: el build de producción arranca y juega en Chrome sin
interfaz (service worker `tokyo-loop-<generación>`, claves `yamanote-`, sin
errores) y en **Safari de un simulador de iPhone 17 con iOS 26.5**
(`simulador-ios/`): WebKit compila todos los sombreadores, también lo
publicado (`ed1fc43`). Un simulador no mide rendimiento de teléfono.

Solo puede hacerlo una persona:

- Las dos sondas en el iPhone (nocturna y de mediodía, en las dos vistas de
  cabina, con sonido): `certificacion-movil-0.2.4.md`. Son lo único que dice
  si un teléfono aguanta la 0.2.4, y lo que abre o cierra todo lo que esta
  tanda deja apagado por coste.
- Oír el rumor de calle con la imagen delante (Diego no puede).
- Decidir la vista de cabina por defecto, y si un ciclo 0.3 de arte de autor
  (edificios modelados y texturizados, luz nocturna que toque el suelo,
  tráfico) merece abrirse: es lo que el equipo dijo, por unanimidad, que hace
  falta para acercarse a un ×4.

## 10. El panel de aceptación, y lo que se hizo después

Los siete, con este informe y el árbol delante (`aceptacion-tanda5.md`):
**siete ochos, ningún bloqueo, etiqueta «ninguna»**, los nueve valores por
defecto de la §7 firmados por los siete sin un solo «lo cambiaría», y la misma
cuenta de todos: el cuadro cambia a la primera mirada en 2 de 13 poses y no
empeora en ninguna.

Dejaron cuatro arreglos «antes de publicar, si es barato»:

| Quién | Qué | Hecho |
|---|---|---|
| Marco | La §6.3 decía que las optimizaciones no ahorran nada; de noche ahorran 3–4 puntos, y «todo apagado» no vuelve al coste de lo publicado | corregido arriba y en `SISTEMAS-0.2.4.md` §9 |
| Sam | Cuatro poses «suben a 11» solo por peatones, que son aleatorios | dicho en la §3.3 |
| Lena | Vista amplia a 640×480, andén a la derecha (Uji, Kiyomizu): la palanca subida tapaba al empleado y ≈ 40 % del 駅名標; el paquete y este informe decían «0 % a 640» | **arreglado**: en ese diseño la palanca vuelve a su sitio publicado (`style.css`); el empleado y el cartel quedan libres como en lo publicado, 戸締 y ATS siguen libres, y su leyenda vuelve a tapar el extremo derecho del LED 次は, como en lo publicado. La afirmación del 0 % era falsa en los andenes a la derecha: el paquete midió el cartel con el tren en andenes a la izquierda |
| Haruto | En los tramos de borde de autor (Yokohama→Susukino, Susukino→Nishiki, lado del parque de Nara) la valla del corredor se corta y los dos carriles interiores de peatones caen en el arcén, a 5–6 m del carril exterior: «se lee como entrada en zona ferroviaria» | **no hecho, y no era barato**: se probó. Rechazar todo lo que queda por dentro de la fachada de autor (14,6 u) vacía la calle de Susukino; rechazar solo los dos carriles interiores (10,6 u) deja una o dos figuras en `susukino-cab-day`, por debajo del suelo de presencia que el acta firmó (≥ 8 visibles). El pavimento de delante de las tiendas ES esos dos carriles; hace falta que el plan distinga arcén de pavimento, y eso es trabajo de la tanda siguiente. Queda declarado |

Después del panel solo cambió eso: una regla de CSS de la vista amplia en 4:3
y documentación. Las medidas de GPU y la tabla de coste son de `0ee8284`; lo
posterior son tests, documentos y tres cambios de código pequeños (los
fusibles del barrio dicen lo que se dibuja, `refitToHud`, la caché de rects
del HUD por diseño), ninguno en un sombreador ni en lo que se dibuja con los
valores por defecto — las trece poses salen iguales salvo la gente.

