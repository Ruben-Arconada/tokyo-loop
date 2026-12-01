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

| Paquete | Commit | Qué es | Fusibles |
|---|---|---|---|
| D5-3 | `ac1fadc` | La tabla de ocupación de las parcelas sale del texto del sombreador a una textura de 32×64; y, como cambio declarado, solares con uso (asfalto con plazas, grava), ningún 畑 junto a una parada de ciudad, surcos variados, arrozal con 畦 | `?parcelfast=legacy`, `?lots=legacy\|on` |
| D5-2 | `a923e55` | Lo que una fachada sabe una vez se calcula una vez por edificio (`aFacStatic`); hueco de ventana con carpintería, planta baja de escaparate, balcones de la fila 1, borde terminado de Susukino y rótulos con letra | `?facstatic=legacy`, `?facdepth=off`, `?kanbantext=off` |
| D5-1 | `bd3f05f` → v2 `cd1830a` | Casas de la franja con familias de tejado, aderezo, coches en los solares y ventanas encendidas de noche | `?rowlife=off`, `?rowcars=off`, `?rownight=off` |
| D5-4 | `d2ff647` | 袖看板 con letra, halo y charco de luz; peatones y bicis en las aceras; rumor de calle | `?sode=off`, `?street=off` |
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
mirada» en al menos cuatro de las poses que reclama. Ninguno la pasó.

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

## 6. GPU: la regla 6

**La regla:** la tanda no puede costar más GPU de escritorio que `ed1fc43`.
**Cómo se midió:** cabina a mediodía, 11 poses, 9 muestras por pose (se toma
la más rápida), el árbol publicado servido desde un worktree en la misma
sesión, **parejas** publicado/tanda una detrás de otra alternando el orden, 12
pasadas por configuración. El Mac no estaba en silencio (otros programas
abiertos): la suma de lo publicado se movió entre 13,1 y 17,2 ms de una pasada
a otra, así que lo que se compara es la diferencia dentro de cada pareja.
Sumas en `docs/rc/rc-0.2.4/gpu-tanda5.json`.

| Configuración | Diferencia con lo publicado (mediana de las parejas) | Parejas en que cuesta más |
|---|---|---|
| Los diez fusibles apagados | +1,1 % | 5 de 10 |
| Todo encendido | **+8,3 %** (y +10,2 % en otra serie) | 8 de 12 (12 de 12) |
| Todo menos los solares (`lots=legacy`) | +3,5 % (y +3,3 % en otra serie) | 7 de 12 (6 de 12) |
| Sin solares ni coches | +4,5 % (media +1,4 %) | 7 de 12 |
| **Sin solares, coches ni barrio** (fachada, rótulos, calle y las dos optimizaciones) | **+0,1 %** (media −1,8 %) | 6 de 12 |

Leído sin adornos:

- Con la puerta tal como la escribió el acta (mediana de la tanda ≤ mediana de
  lo publicado + su dispersión) pasan todas, porque la dispersión de hoy es
  grande. Esa lectura no vale: aprobaría el ruido.
- Lo que sí dicen las parejas: **todo encendido cuesta más** (≈ +8–10 %). Los
  solares nuevos son la mayor parte (≈ +5 %): el paquete que tenía que pagar
  la tanda la encarece cuando enciende su cambio declarado. El barrio v2
  cuesta ≈ +3–4 %, en el límite de lo que este instrumento distingue.
- Fachada con fondo, rótulos con letra, 袖看板 y gente en las aceras, juntos y
  con las dos optimizaciones, **no se distinguen de lo publicado**.
- Las dos optimizaciones no ahorran nada medible en este escritorio (el
  autor de D5-2 midió −5,7 % para `facstatic` sola; en parejas contra lo
  publicado no aparece). Se quedan porque quitan del vértice tres bucles de
  64, 30 y 24 vueltas y de la compilación una tabla que cambiaba con el
  mundo; su beneficio, si lo hay, está en el teléfono y sin medir.
