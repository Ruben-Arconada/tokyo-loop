# Informe de integración — segunda tanda de la release candidate 0.2.4

Fecha: 2026-12-01. Rama `rc-0.2.4`. Lo escribe quien integra, para el panel:
qué ha entrado, qué mide el build **integrado** y qué puertas del acta NO se
cumplen y necesitan una firma, una enmienda o una vuelta a legacy.

Actas de las que sale el trabajo: `acta-diseno-0.2.4-ronda2.md` (paquetes
D2-1…D2-5) y `acta-diseno-0.2.4-ronda3.md` (D3-1…D3-3). Cada paquete se
implementó en su worktree, pasó por un revisor de código y por una mirada
independiente con capturas propias, y por una ronda de arreglos.

## 1. Qué hay integrado

| Paquete | Commit | Qué es | Por defecto |
|---|---|---|---|
| D2-1 | `dc724a5` | Rótulos de comercio en la fachada (capa del mismo programa) | `kanban` encendido; **`facadefill` apagado (opt-in)** |
| D2-3 | `dd8b4ac` | Neón de estación en una malla, cordillera en tres capas, bosquetes, copas | encendido |
| D2-2 | `ec6de59` | Retícula de torres y tejido urbano (638 bloques bajos en dos filas) | encendido |
| D2-4 | `1811fbd` | Andén de Tokio, suelo nocturno de Nagoya, verde de Nara | encendido |
| D3-3 | `0fa8c54` | Techo del tren: gris, aire acondicionado, pantógrafo | encendido |
| D3-1 | `3e5c1d9` | Cabina horneada por posición + fabricación del techo | **integrado; la puerta 14 no pasó (6/11 y 4/11; en las 4:3, 4 de 4 por la nueva; en las anchas, indistinguible)**. Horneado en legacy; techo fabricado encendido por enmienda de los siete posterior al resultado |
| D3-2 | `3e5c1d9` | Tinte de hora en la cabina | **apagado (opt-in `?cabsky=on`)** |
| D2-5 | — (`rc/d2-5-calles`) | Calles como geometría | **no entra**: sus dos revisores y su ingeniero coinciden en que desde la cabina no se ve y en que no pasa su prueba de acabado (resolución en el acta de la ronda 2) |

Orden de merge: el del acta (D2-1 → D2-3 → D2-2 → D2-4). `worldReferences.ts`
se re-capturó en cada merge; con los fusibles de un paquete apagados, el mundo
es el de la captura anterior, ocho de ocho.

## 2. Lo que mide el build integrado

**Coste (66 poses de `__table()`, 800×370, DPR 2, carga limpia), re-medido en
HEAD `3e5c1d9` — con los ocho paquetes integrados, cabina y techo del tren
incluidos — y con el MISMO protocolo en dos configuraciones: por defecto, y con
todos los fusibles de la tanda apagados.** (La primera versión de este informe
traía una tabla tomada antes del merge de la cabina y comparaba programas con
protocolos distintos; el panel de aceptación lo señaló y aquí está corregido.)

Con todos los fusibles de la tanda apagados
(`?kanban=off&neonatlas=off&groves=off&ridge=legacy&crowns=legacy&fabric=off&towergrid=legacy&terminalfix=legacy&nightground=legacy&greentone=legacy&trainroof=off&cabbake=legacy&cabceil=legacy`),
las 66 filas son **idénticas** a `docs/rc/rc-0.2.4/cost-table.json` en draws,
triángulos, draws y triángulos de sombra, programas y texturas: diferencia 0 en
todo.

| | Candidata | Integrado, por defecto |
|---|---|---|
| Draws, por pose | — | **−2 a −4 en las 66** (ninguna sube; las exteriores, −2, llevan el +1 del pantógrafo) |
| Peor pose de día (draws) | 178 (nara-platform) | 176 |
| Peor pose de noche (draws) | 161 (nagoya-platform) | 158 |
| fukuoka-platform-2200 (la más justa del libro de cuentas) | 144 | 141 |
| Triángulos, por pose | — | +6.648 a +22.066 (margen acordado ≈116k) |
| Peor pose (triángulos) | 385.482 (tokyo-platform-1300) | 394.298 |
| Pase de sombra | 19 draws / 64.558 tri como máximo | 19 / 64.376 (−182 tri en todas, 0 draws de diferencia) |
| Texturas | 29,99 MiB | +0,42 MiB en las 66 (el atlas de neón) |
| Programas | 155 al final del barrido | **155, el mismo conjunto de claves de caché** (0 claves nuevas, 0 desaparecidas); por fila, −1…0 |
| Cabina (`data-cab0212`) | 20 draws / 2.992 tri / 10 tex | 20 / 3.288 / 10 (tope 3.500) |

**Luma nocturna del parabrisas** (mismo arnés): nagoya-cab-night 63,41 = +8,6 %
sobre 0.2.3 (puerta ≤ +10 %; la candidata estaba en +14 %). dotonbori-cab-night
62,23 frente a 57,35 de la candidata: la calle youth del tejido queda encendida.
(Sam las re-midió por su cuenta: 63,67 y 62,50.)

**Mundo.** `__semanticDiff` por defecto frente a todo apagado: exactamente 21
grupos — los seis `city-buildings-*`, `city-fabric-business/-youth`,
`neon-signs` y `neon-signs-0…5`, `grove-crowns`, `horizon-peaks`,
`pine-foliage`, `pine-trunks`, `canopy-cards` y `stationkit-terminal`. Con
`?crowns=legacy` cambian solo `canopy-cards` y `pine-foliage`, y vuelven al hash
anterior. Recuentos: pinos 159 → 146 (los 13 que D2-2 no planta dentro de un
bloque); `canopy-cards` 1.854, sin cambio.

**Pruebas**: `npx tsc --noEmit` limpio, `npm test` 810 de 810, `npm run build`
en verde. `?canon&checkWorld` 8 de 8 contra la tabla re-capturada.

**GPU de cabina a mediodía, intercalada ×3** (11 poses de cabina a las 13:00,
9 muestras por pose, cuatro configuraciones alternadas tres veces: por defecto,
`?fabric=off`, toda la tanda apagada, y cabina en legacy). Suma de medianas:
por defecto 11,89 ms; sin tejido 14,22; todo apagado 13,44; cabina legacy 13,78.
Cocientes: 0,84 frente a sin tejido, 0,88 frente a todo apagado, 0,86 frente a
cabina legacy. **No certifican nada**: entre tres pasadas IDÉNTICAS la suma
varió un 41–49 % (la máquina corría una veintena de navegadores de los agentes
a la vez). Lo único que se puede decir es que no aparece una regresión por
encima del ruido. Las puertas de +2 %, +5 % y +0,5 % no son resolubles con el
temporizador de escritorio; las deciden las dos sondas del iPhone.

**Separación de commits: no cumplida, declarada.** Las actas firmaban commits
separados (el neón solo, la retícula de torres sola; cabbake, cabceil y cabsky
en tres). Las ramas de los ingenieros los tienen así (`rc/d2-3-verde-neon`,
`rc/d2-2-tejido`, `rc/d3-cabina`), pero la integración fue por squash: un
commit por paquete (`dd8b4ac`, `ec6de59`, `3e5c1d9`). En `rc-0.2.4` la
reversión parcial existe solo por fusible, no por `git revert`.

## 3. Puertas del acta que NO se cumplen — lo que el panel tiene que decidir

### D2-2 · Tejido urbano

1. **Puerta de Aiko (−50 % de suelo liso visible)**: mide −9,4 % en
   tokyo-cab-day-4x3, −11,7 % en tokyo-platform-cctv y 0 % en
   fukuoka-cab-day-4x3. Causa medida: la franja de 7–15 u junto a la valla, que
   el propio acta prohíbe construir, es el 51 % (Tokio) y el 64 % (Fukuoka) del
   suelo de la máscara; y la llegada a Fukuoka es tramo quiet con casas, donde
   el acta no deja poner tejido. En la franja alcanzable (15–110 u) Tokio baja
   un 19,4 %.
2. **Marco (c), una esfera envolvente por zona**: son dos pools de medio anillo.
   Por zona costaba +13 draws (el plano lejano está a 9.000 u y la esfera solo
   recorta por dirección). Coste real: 6.380 tri en todo el anillo, +1/+2 draws.
3. **«Sombra idéntica a la RC»**: el pase de sombra pierde 182 triángulos en
   todas las poses (13 pinos que habrían crecido dentro de un bloque no se
   plantan; sus dados se tiran igual). Es «menos», no «idéntico».
4. **Cámara orbital**: en los flancos de salida no hay bloques altos delante
   (0 %), pero con el pitch mínimo el 12,3 % / 6,5 % del anillo tiene un bloque
   delante del tren. Medido y declarado; el arreglo de fondo es colisión de
   cámara en `Game.ts`.
5. **Desviación**: «en mid, nada por debajo de 60 u» se sustituyó por la cota
   de la fórmula de las casas (sus 470 ranuras), fijada al código por el test.
6. **Lena (c)**: «`fabric` activado por defecto en main solo después de las dos
   sondas del iPhone». **Propuesta de quien integra**: la RC es el vehículo de
   esas sondas —una PWA instalada no admite fusibles de URL, así que para que
   Rubén mida el tejido en su teléfono tiene que ir encendido en la URL de
   siempre—. Se publica encendido como release candidate, con el compromiso
   escrito de que si una sonda suspende por su culpa el defecto pasa a apagado
   sin revertir código, y `?fabric=off` queda como primer peldaño de la
   escalera C2 (ya está en SISTEMAS §9).

### D2-3 · Neón, cordillera, bosquetes

7. **`__semanticDiff`** incluye `pine-foliage` y `canopy-cards` además de la
   lista firmada (neón, bosquetes, cordillera): los cambia el propio punto (4)
   del acta (cono asentado, copa de cerezo cerrada). Hace falta la enmienda.
8. **Cordillera sin luz ni niebla**: es una silueta pintada con el cielo más
   oscuro que puede tener encima. Sigue en el pool `horizon-peaks`, 1 draw,
   0 programas. ¿Vale como «mismo pool»?
9. **VEG-2**: las firmas con el contrato real (oclusiones contadas por el
   builder y exigidas a cero, 3 px en ancho y alto, 261 copas en cuatro tramos).
10. Con `?air=legacy` (peldaño C2) pueden verse copas veladas a más de 1080 u en
    el centro de nara-cab-day.

### D2-1 · Rótulos

11. **`facadefill` no pasó sus puertas** y queda de opt-in. Con él apagado, la
    puerta «contraste vano/muro ≥ 1,3 en susukino-cab-day» no es medible (no hay
    cara métrica en sombra en esa pose). ¿No aplicable?
12. **Downtown** lleva solo columnas, en paleta fría (opción a). La opción (b),
    pared completa, queda para una prueba a ciegas si el panel la quiere.
13. Los landmarks horneados no llevan rótulo. Los bloques de autor de Susukino
    y Nishiki tampoco (habría que tocar ArtPass021).

### D2-4 · Acabado

Sin puertas medibles abiertas. Deuda anotada: el verde lima del resto del
anillo shitamachi (Takayama, Kanazawa…) y las «barras blancas» del parabrisas,
que son las bases de los cúmulos (dueño: el cielo).

### D3-1 · Cabina horneada y techo fabricado

14. **Aiko (1), labio/techo de la cabecera ≥ 1,6 en pantalla**: 1,54 (4:3 a
    640×480) y 1,59 (667×375 de día); legacy 1,09. La visera tapa el borde más
    brillante, y subir más rompía la puerta de luma ±3 %.
15. **Aiko (1), borde lejano del pupitre / frente ≥ 1,3**: incompatible con el
    tablero en legacy que exige Lena. Sin cambio en pantalla.
16. **Yui (1), el máximo de luma fuera de la luna cae en el marco**: sigue en
    el binnacle (74,4), igual que en la candidata, y la excepción (4) del acta
    lo deja a ±3 %. Tal como está escrita no se puede cumplir.
17. **Decisiones nuevas, para firmar**: las caras que nunca entran en el cuadro
    frontal se quedan en legacy (es lo que permite cumplir a la vez la media
    por área y la de pantalla); la cabecera se cuadra sobre su propia media.
18. **Horneado < 5 ms**: 4,0–4,6 ms en escritorio (6,5 ms con cuatro Chromes en
    paralelo). Sin medir en teléfono.
19. **Regla de Sam (4)**: con puertas abiertas, `cabbake` y `cabceil` deberían
    ir a legacy por defecto. Hoy están encendidos: lo decide este panel.
20. **Haruto**: la asimetría del techo (室内灯 a un lado, ラインデリア corta al otro).

### D3-2 · Tinte de hora

21. **Dos condiciones firmadas son incompatibles** sobre el forro uguisu: giro
    de matiz ≤ 10° (Yui) y ΔE ≥ 3 al atardecer (Aiko). Con el guard de matiz
    mide ΔE 0,9: nadie lo ve. Queda de opt-in. El panel elige una de las dos
    condiciones o retira el paquete.

### D3-3 · Techo del tren

22. **Haruto**: firma de la colocación (pantógrafo en el coche central, sobre el
    bogie trasero, codo hacia ese extremo; aire a ±1,6/±3,9 m del centro).
23. **Haruto y Yui**: los bogies en gris de techo (un solo material; un segundo
    color sería un programa nuevo).

## 4. Lo que dijeron las miradas independientes sobre la magnitud

Cada revisor visual estimó, pose a pose, cuánto vale la imagen por defecto si
la de fusibles apagados vale 10 (primera pasada, antes de los arreglos):

| Paquete | Media en las 13 poses de la prueba | Dónde se nota |
|---|---|---|
| D2-1 rótulos | ≈ 10,1 | Dōtonbori de noche 11; estaciones youth fuera de la prueba 11–11,5 |
| D2-2 tejido | ≈ 10,5 | Dōtonbori noche 13, CCTV de Tokio 11,5, Tokio y Nagoya 11 |
| D2-3 neón/verde | ≈ 10,0 | Nara y Takayama 10,5 |
| D2-4 acabado | ≈ 10,3 | CCTV de Tokio 12, Nara 11 |
| D3-1/2 cabina | ≈ 10,1–10,4 | solo en 4:3 |
| D3-3 techo | mediana 10 | Enoshima exterior 11,5 |

Es decir: **la tanda se nota en media docena de poses y en ninguna se acerca a
duplicar**. La prueba a ciegas de la sesión 6 dirá el número; quien integra no
espera que la mediana se mueva mucho de 18.

## 5. Lo que solo pueden hacer personas (pendiente, no bloquea la RC)

- Las dos sondas del iPhone (nocturna y de mediodía).
- Vídeos de 10 s de Yui con ojos humanos (aquí se sustituyeron por series de
  fotogramas medidas) y los clips con sonido de Diego.
- La prueba de Lena con ≥ 10 observadores, 5 de fuera del equipo.
- La lectura por una persona nativa del japonés de la ficha.
