# Informe de integración — cuarta tanda de la release candidate 0.2.4

Fecha: 2026-12-01. Rama `rc-0.2.4`. Lo escribe quien integra, para el panel:
qué ha entrado, qué mide el build **integrado** y qué puertas del acta de la
cuarta reunión (`acta-diseno-0.2.4-ronda4.md`) NO se cumplen y necesitan una
firma, una enmienda o un fusible apagado.

Cada paquete se implementó en su worktree, pasó por un revisor de código y por
una mirada independiente que puntuó cada pose «a la primera mirada» (la primera
puerta de esta tanda), y por una ronda de arreglos.

## 1. Qué hay integrado

| Paquete | Commit | Qué es | Por defecto |
|---|---|---|---|
| D4-3 | `fd9c8fd` | Familias de acabado en torres y rótulos con valor y energía propios | encendido (`?facadefam=off`) |
| D4-2 | `9033d5c` | Frente de calle alto: bajo junto a la valla, torre detrás, pared en el otro flanco, noche encendida | encendido (`?fabrictall=off`) |
| D4-5 | `5e4bdd7` | Parcelas en el sombreador del terreno: arrozales, huertos, solares | encendido (`?parcels=off`) |
| D4-4 | `be578d9` | Franja junto a la valla: 1.633 casas, cobertizos, muros, setos | encendido (`?nearrow=off`) |
| D4-1 | `d73a2c4` | Vista de cabina amplia, opción en Pausa | **la clásica es el defecto**; la amplia con un toque o `?cabview=wide` |

Además, desde la tanda anterior:

| Qué | Commit | Estado |
|---|---|---|
| Arreglos del panel de aceptación (cordillera dentro del aire de su hora, repintado sin trabajo por frame, `buildMs` en el PerfLog) | `ad1d99f` | integrado |
| D2-5, calles como geometría | — | **no entró** (resolución en el acta de la ronda 2): desde la cabina no se veía |
| Cabina D3-1 | `4e21271` | la A/B a ciegas NO pasó (6 de 11 y 4 de 11). Horneado en legacy; techo fabricado encendido por enmienda de los siete, posterior al resultado y declarada |
| **Dos fallos que vio Rubén jugando** | `f4dd1e2` (en producción desde `91347ab`) | corregidos y publicados aparte: los carteles de estación se quedaban en blanco si no se paraba en cada estación; el empleado del andén saludaba fuera del parabrisas |

Orden de merge: D4-3 → D4-2 → D4-5 → D4-4 → D4-1 (el acta pedía D4-5 antes que
D4-2; no comparten ficheros y D4-5 terminó después: sin efecto). D4-4 se
fusionó después de D4-2, como manda el acta, y lee su plan real.
`worldReferences.ts` se re-capturó en cada merge que mueve el mundo (D4-2,
D4-4); con el fusible de un paquete apagado, el mundo es el de la captura
anterior, ocho de ocho.

## 2. Lo que mide el build integrado

**Coste (66 poses de `__table()`, 800×370, DPR 2, carga limpia), contra la
tabla de la candidata publicada.**

| | Candidata | Tanda 2 (sesión a ciegas 6) | Integrado hoy |
|---|---|---|---|
| Draws, por pose | — | −4 a −2 | **−2 a 0 en las 66** (ninguna sube sobre la candidata) |
| Peor pose de día (draws) | 178 (nara-platform) | 176 | 178 |
| Peor pose de noche (draws) | 161 (nagoya-platform) | 158 | 160 |
| fukuoka-platform-2200 | 144 | 141 | 143 |
| Triángulos, por pose | — | +6,6k a +22k | **+38k a +53k** (margen acordado ≈ 116k) |
| Peor pose (triángulos) | 385.482 (tokyo-platform-1300) | 394.298 | 425.496 |
| Pase de sombra | 19 draws / 64.558 tri | 19 / 64.376 | 19 / 64.404 (draws idénticos; −154 tri en todas) |
| Texturas | 29,99 MiB | +0,42 | +0,42 a +0,44 |
| Programas | 155 claves | las mismas 155 | **las mismas 155** (0 nuevas, 0 desaparecidas) |
| Cabina (`data-cab0212`) | 20 / 2.992 / 10 | 20 / 3.288 / 10 | 20 draws / 3.168 tri / 10 texturas (techo sí, horneado no) |

De los triángulos, 31.000–31.600 por pose son D4-4: sus dos mallas abarcan el
anillo y se dibujan enteras en todas las poses, se vea la franja o no (punto 17).

**Pruebas** (en el momento de esta tabla; el árbol final, con 905, en el §7): `npx tsc --noEmit` limpio, `npm test` 901 de 901, `npm run build`
en verde. `?canon&checkWorld` 8 de 8 contra la tabla re-capturada, dos cargas.

**GPU de cabina a mediodía, intercalada ×3, EN FRÍO** — ver §2.1.

## 2.1 GPU en frío

Medida con la máquina libre (ningún agente ni otro navegador corriendo): 11
poses de cabina a las 13:00, 9 muestras por pose, cinco configuraciones
alternadas tres veces. La configuración por defecto va DOS veces en cada
vuelta, para medir cuánto se mueve el instrumento entre pasadas idénticas.

| Configuración | Suma de medianas (ms) | Por defecto frente a ella |
|---|---:|---:|
| Por defecto (todo encendido, vista clásica) | 11,75 y 12,17 (media 11,96) | — |
| `?cabceil=legacy` (sin el techo fabricado) | 11,63 | +2,9 % |
| Cuarta tanda apagada (`fabrictall`, `facadefam`, `nearrow`, `parcels`) | 11,10 | **+7,8 %** |
| Todo apagado (la candidata publicada) | 10,88 | **+10,0 %** |

**Dispersión del instrumento**: entre las seis pasadas idénticas, la suma fue
de 11,63 a 12,54 ms: un **7,6 %** de máximo a mínimo. Lo que queda por debajo
de eso no se puede afirmar.

Lectura honesta:
- **Techo de cabina (`cabceil`)**: +2,9 %, dentro de la dispersión. No hay
  regresión detectable, así que sigue encendido según la enmienda de los siete.
  Esta comprobación solo detecta un coste grosero, no uno fino: lo certifica la
  sonda de mediodía del iPhone.
- **La cuarta tanda**: +7,8 % sobre la tanda anterior, justo en el borde de la
  dispersión: hay un coste real, del orden del 5–8 %. Sus topes de escritorio
  (D4-2 ≤ +15 %, D4-3 ≤ +8 %, D4-5 ≤ +5 % en Nara, conjunto ≤ +20 %) se cumplen.
- **Las dos tandas juntas**: +10 % sobre la candidata publicada, por encima de
  la dispersión. Y la candidata ya medía ×1,17 sobre 0.2.3 con este mismo
  temporizador: la cabina a mediodía está en torno a **×1,29 de 0.2.3 en
  escritorio**. Ningún teléfono lo ha medido. Es el mayor riesgo de la tanda.

## 3. Puertas del acta que NO se cumplen — lo que el panel tiene que decidir

Las primeras puertas («se ve») las juzga el panel con las capturas del build
integrado delante: cada paquete se puntuó solo, y juntos no son lo mismo (D4-2
solo era un 12; D4-2 con las familias y los rótulos de D4-3 es otra imagen).

### D4-1 · Vista amplia

1. **Instrumento ya tapado en parte por la clásica.** El acta pedía que lo que
   la clásica deja ≥ 95 % libre siga ≥ 95 %: cumple. Para lo que la clásica YA
   tapa en 4:3 con HUD, el ingeniero puso un suelo: conservar ≥ 50 % de lo que
   la clásica muestra. El revisor proponía «no peor que la clásica», que medido
   devuelve la lente a 67° y anula la amplia en 4:3.
2. **Triángulos por pose en la amplia**: hasta +1.720 a 640×480 (mira más
   abajo), con draws de −21 a 0. El tope escrito era 0.
3. **Un salto de lente** en ventanas de 480 px de alto, entre 645 y 646 px de
   ancho (56,9° → 67,9°): es la propia condición del acta cambiando de lado.
4. **次は/NEXT a medias en 4:3 con HUD**: en la amplia la columna de la palanca
   lo deja libre al 54 % (93 % en la clásica); a cambio el 速度計 pasa de 45 a
   73 % libre y el BC/MR de 60 a 90 %.

### D4-2 · Frente de calle alto

5. **«Se ve»**: su ingeniero se puntúa 12, 12, 12, 12, 12 y 11 (Kamakura).
6. **Bajo en primer plano de la cámara exterior**: tope del 22 % del cuadro
   (el bloque de Enoshima de la tanda anterior era un cuarto); las torres, 5 %.
7. **La protección de la estación** pasa de la ventana en blanco de D2
   (190 × 30 u) a: 70 m propios + suelo y línea de cada poste de neón, cuyas
   posiciones salen de repetir los dados del flujo `signage`. Acoplamiento
   nuevo, fijado por un test.
8. **Pase de sombra**: +28 triángulos en las 66 poses (dos pinos), 0 draws.
9. **Kamakura**: su flanco de pared es el mar y el de cámara, casas de Scenery.
   ¿Sigue reclamada?
10. **Flanco espejo de la órbita**: 38 de 262 lotes de la fila 1 tapan desde el
    rumbo contrario al de arranque. Medido y declarado, como preveía el acta.

### D4-3 · Familias y rótulos

11. **Residuo en Hiroshima**: 9 píxeles de rótulo dentro del rect ampliado del
    駅名標 (de 1.095), de un edificio más allá de las 165 u de la cuña.
12. **No entregado**: las ventanas del borde de autor de Susukino. Susukino y
    Nishiki siguen sin cambiar.
13. **Coste en el vértice sin medir en teléfono** (bucles de 64 y 30 por
    vértice de fachada); el tope de ALU se contó a mano.

### D4-4 · Franja de valla

14. **Tiempo de construcción**: ≈ 73 ms en escritorio; el tope del acta eran 40.
15. **Postes hectométricos**: 4 de 114 lecturas de contraste bajo su valor de
    hoy, todas en postes de 1 a 2 px de ancho.
16. **«Se ve»**: Tokio 13 y Kamakura 13; Fukuoka 11 y cámara de andén 11,5.
17. **Hallazgo de integración**: 32.412 triángulos que se dibujan siempre (dos
    mallas que abarcan el anillo). Cabe en el margen; trocearlas por tramo
    costaría draws.

### D4-5 · Parcelas

18. **Tope de 30 ALU por píxel**: no se cumple (a mano, 150–200 en la cinta del
    terraplén). p95 de escritorio en Nara +2,5 %. Pide que decidan el p95 y la
    sonda de mediodía; `?parcels=off` es el peldaño.
19. **Agua lejana frente a la niebla** (ΔE ≤ 3 a ≥ 150 u): mide 20,7 en
    Takayama y 40,5 en Kiyomizu al atardecer. Tirar de ella hacia la niebla era
    lo que la hacía leerse como nieve; ahora converge como el suelo de al lado.
20. **Contraste del balasto**: 8 de 10 cabinas igual o mejor; Nara −0,9 % y
    Nagoya de noche −0,1 % bajo su propio valor.
21. **«Se ve»**: Nara 13,5; Takayama 12,5; Kiyomizu 12; Enoshima 11,5–12.
22. **Recorrido de ocupación**: ≈ 290 ms una vez, al construir el programa de
    terreno, en escritorio. Sin medir en teléfono.

### Fuera de los cinco paquetes

23. **El empleado del andén** (lo vio Rubén): pasa de z = 29,5 a z = 34,1, bajo
    el 駅名標 del maquinista, dentro del parabrisas con el tren parado; el brazo
    de vía libre sube al cerrar puertas, la reverencia va con el tren aún
    parado y otra lo despide al arrancar. Falta la lectura de Haruto (orden de
    los gestos) y de Lena.
24. **Nombre latino del 駅名標**: de 42 a 58 px (el kanji, 98). Falta la lectura
    de Haruto y de Yui.
25. **Los carteles colgantes dicen «のりば»** en las 30 estaciones, no el nombre.
    Rubén preguntó por «los carteles»; se le ha dicho y se espera su respuesta.
    ¿Los cambiaría el equipo a 駅名標 colgante con el nombre?

## 4. Lo que dijeron las miradas independientes, paquete a paquete

Primera pasada, antes de los arreglos, con el fusible apagado en 10:

| Paquete | Poses reclamadas | Puntuación independiente (1.ª pasada) | Ingeniero, tras los arreglos |
|---|---|---|---|
| D4-1 (corrida amplia) | las cuatro 4:3 | 13 · 13 · 13 · 13,5 | 13 · 13 · 13,5 · 14 |
| D4-2 | 6 | media 11,5 | 12 · 12 · 12 · 12 · 12 · 11 |
| D4-3 | 6 | 2 de 6 llegaban a 13 | 13 · 14 · 14 · 13 · 13,5 · 13 |
| D4-4 | 4 | 12,5 · 10,5 · 13 · 11,5 | 13 · 11 · 13 · 11,5 |
| D4-5 | 4 | 12 · 11 · 12 · (takayama) | 13,5 · 12,5 · 12 · 12 |

Nadie ha puntuado todavía el conjunto. Eso lo hacen la sesión a ciegas 7 (dos
corridas: vista clásica y vista amplia) y este panel.

## 5. Lo que solo pueden hacer personas (pendiente, no bloquea la RC)

- Las dos sondas del iPhone, con sonido, y también con la vista amplia
  (`certificacion-movil-0.2.4.md`). Esta tanda sube los fragmentos: más
  fachada, más suelo trabajado y, en la amplia, más mundo en el cuadro.
- La prueba de Lena con ≥ 10 observadores, los vídeos de Yui y los clips de
  Diego.
- La decisión de Rubén sobre la vista de cabina por defecto.
- La lectura por una persona nativa del japonés de la ficha.

## 6. La sesión a ciegas 7 y las medidas del conjunto (añadido tras medir)

Todo lo de esta sección se midió sobre el árbol integrado. Los tres arreglos
que salieron de medir están en `3d5ca65` y `22f8aa2`; lo que cambian respecto
de lo que vieron los jueces a ciegas se dice en el punto 28.

### 6.1 Sesión a ciegas 7 — 0.2.3 frente a hoy (jueces sin contexto)

Los siete perfiles del panel en instancias SIN contexto (no son siete personas nuevas: son los mismos perfiles, sin memoria del proyecto ni acceso al repositorio), trece parejas barajadas, 0.2.3 = 10. La mediana global de las 91 estimaciones va en la tabla; la mediana de las medianas por pose es 20 (clásica), 30 (amplia) y 14 (solo tanda). Claves y resultados:
`ciego-0.2.4-sesion-7/`, `-sesion-7-amplia/`, `-sesion-7-tanda/`.

| Corrida | Preferencias (hoy / antes / igual) | Magnitud mediana |
|---|---|---:|
| Vista **clásica** (la de por defecto) | 91 / 0 / 0 | **22** (×2,2) |
| Vista **amplia** (opción de Pausa) | 91 / 0 / 0 | **28** (×2,8) |
| Solo esta tanda (tanda 2 → hoy, clásica; tanda 2 = 10) | 89 / 2 / 0 | **13** (×1,3) |

Por pose (mediana de siete), clásica → amplia:

| Pose | Clásica | Amplia | Solo tanda |
|---|---:|---:|---:|
| enoshima-exterior-day | 30 | 30 | 14 |
| tokyo-platform-cctv | 30 | 35 | 16 |
| dotonbori-cab-night | 25 | 30 | 12 (5 a 2) |
| nagoya-cab-night | 25 | 30 | 15 |
| nagoya-cab-day | 25 | 32 | 16 |
| nara-cab-day | 22 | 30 | 14 |
| tokyo-cab-day-4x3 | 20 | 30 | 15 |
| kamakura-cab-day-4x3 | 20 | 30 | 14 |
| kiyomizu-exterior-dusk | 20 | 18 | 11,5 |
| takayama-cab-day-4x3 | 18 | 22 | 12 |
| nishiki-cab-day | 18 | 25 | 11 |
| fukuoka-cab-day-4x3 | 18 | 22 | 13 |
| susukino-cab-day | 16 | 20 | 10,5 |

El titular de la vista clásica **no se ha movido** desde la sesión 6 (22),
aunque la comparación directa dice que esta tanda sola vale ×1,3 sobre la
anterior: la escala de magnitud de un juez sin contexto se satura hacia 2–3, y
la palanca mayor que queda es el encuadre (22 → 28).

Las demás lecturas del acta original:

| Lectura | Resultado | ¿Pasa? |
|---|---|---|
| Preferencia en las trece | 91 de 91 | sí |
| Estaciones del año | 7 de 7 jueces aciertan las cuatro | sí |
| Noche | 7 de 7 | sí |
| Velocidad (40/80/110) | 7 de 7 | sí |
| Familias con el tren parado | 7 de 7 con ≥ 5 de 6 | sí |
| Familias en el CCTV | 6 de 7 con ≥ 9 de 12 (Haruto: 2) | no del todo |
| Arranque: balasto y plantas | 7 de 7 | sí |
| Arranque: lado del sol | 4 de 7 | **no** |
| Orden de las horas, Nagoya | 2 de 7 | **no** |
| Orden de las horas, Takayama | 0 de 7 | **no** |

### 6.2 Medidas que el acta dejó al integrador

**Suelo del tablero** (D4-2/3/4, métrica única): 170 lecturas de 駅名標,
carteles 500/250/100 y postes en las trece poses y en la hoja de 30, de día y
a las 22:00. Tabla completa en `docs/rc/rc-0.2.4/tableros-tanda4.json`.

| | Con los fusibles de la tanda apagados | Tanda 4, primera medida | Con los arreglos |
|---|---:|---:|---:|
| Contraste ≥ mín(2:1, valor anterior) | (es la referencia) | 159 de 170 | **162 de 170** |
| Lecturas con algún píxel de rótulo en el rect ampliado | 43 | 37 | 40 |
| …de ellas, carteles de aproximación | 3 (≤ 25 px) | 2 (675 px en Dōtonbori) | **0** |
| …cartel del maquinista (98 px a 32 u) | 16 (hasta 1.068 px, Nagoya) | 9 (≤ 37 px) | 10 (≤ 26 px) |
| …駅名標 principal a 8,6 u del ojo | 24 (≤ 857 px) | 24 (≤ 2.191 px) | 28 (≤ 2.772 px) |
| …dorso de la 駅名標 en el CCTV de Tokio | 0 | 2 (6 px) | 2 (6 px) |

Lo que se arregló al medir:

- **Dōtonbori de noche, cartel «250»** (pose de la prueba): 675 px de rótulos
  del bajo nuevo detrás del cartel. Ahora un edificio ruidoso cuyo solar entra
  en la caja de un cartel de aproximación guarda la regla silenciosa, como ya
  hacía tras el cartel del maquinista (`KANBAN_APPROACH_BOX`). 675 → 0.
- **Cartel del maquinista sobre una casa blanca** (Dōtonbori 2,16 → 1,72,
  Kawasaki, Enoshima): pasado el andén, en el lado de puertas, la franja de
  valla viste oscuro y no levanta más de 3 u (`NEAR_ROW.driverBackdrop`).
  Dōtonbori y Kawasaki vuelven a pasar el suelo.
- **Tejadillos de aparcamiento casi blancos**: de noche eran lo más claro sin
  luz propia junto a la vía (137 frente a un suelo de 55) y dos jueces del
  ciego los llamaron «losa gris rara». Ahora son gris medio.
- **El 駅名標 siguiente se pinta en el frame en que cambia el objetivo.** El
  medidor vio tableros en blanco al saltar de estación con el arnés.

**Blanco quemado**: ≤ 0,72 % del cuadro en todas las poses medidas. Pasa.

**HUD e instrumentos**: contraste idéntico con la tanda encendida y apagada.
Preexistente y sin tocar: la insignia del código de estación (2,1:1) y el
emoji del tren (3,72:1).

**Luma de la luna de noche** (informativa: la condición «noche intacta» se
levantó en la cuarta reunión por ser de neutralidad): Nagoya 63,3 → 67,9
(0.2.3: 58,4), Dōtonbori 62,2 → 73,7. De día a mediodía la luna es más oscura
(105 → 89): más fachada alta en el cuadro.

### 6.3 Puntos nuevos para el panel (siguen la numeración del §3)

26. **Suelo de contraste: 8 lecturas de 170 no llegan**, todas por poco:
    cartel 250 en `nishiki-cab-day` (1,17 → 1,04: amarillo sobre fachada
    parda, cerca de 1 antes y después); cartel 500 de Arashiyama (1,23 → 1,11
    y 1,49 → 1,36); cartel del maquinista de Enoshima (1,94 → 1,77) y Kanazawa
    (1,54 → 1,53); poste hectométrico de Ginza (1,11 → 1,00); cartel 250 de
    Hiroshima a 110 u (1,83 → 1,79); 駅名標 de Kanazawa visto desde Takayama
    (1,27 → 1,24). ¿Se firma como deriva medida o alguna bloquea?
27. **Rótulos dentro del rect ampliado: la regla literal no se cumple en 40
    lecturas — y no se cumplía en 43 antes de esta tanda.** Tres casos
    distintos: (a) carteles de aproximación: 0, cumplido; (b) cartel del
    maquinista: ≤ 26 px de neón lejano (a más de 165 u, fuera de la cuña) en
    Dōtonbori, Arashiyama, Sendai, Hiroshima y Enoshima; (c) la 駅名標
    principal vista desde 25 u antes del punto de parada: está a 8,6 u del
    ojo, ocupa 40.000 px y sale a medias del cuadro, así que su rect ampliado
    es media pantalla y cuenta el neón del otro lado de la vía (Hiroshima
    2.772 px; sube respecto de la primera medida porque las casas altas que
    lo tapaban tras el andén ya no están). Su propio contraste de día **no
    baja en ninguna** de las 30 (p. ej. Hiroshima 2,80 → 3,31). No se ha tocado: quitar ese neón sería apagar la calle
    entera. Haruto decide si (c) es un daño o un artefacto de la medida.
28. **La pose `dotonbori-cab-night` ya no es la que votaron los jueces a
    ciegas.** El bloque de la izquierda (detrás del cartel 250) ya no lleva
    rótulos ruidosos; la derecha sí. El 25 (clásica) y el 30 (amplia) de esa
    pose se votaron con neón a los dos lados y **no se ha repetido el ciego**.
    Una pose de trece no mueve la mediana (22), pero se declara.
29. **Tres lecturas del acta original siguen sin pasar**: el orden de las
    horas (0 de 7 en Takayama, 2 de 7 en Nagoya: confunden la mañana con la
    tarde y dos franjas de noche entre sí), el lado del sol en el arranque
    (4 de 7) y las familias en el CCTV (6 de 7).
30. **El titular: ×2,2 con la vista clásica y ×2,8 con la amplia.** Ninguno es
    ×4 ni ×3. Las dos sondas del iPhone siguen sin correr. Etiqueta: ninguna.
31. **Lo que los jueces a ciegas dijeron del lado nuevo** (casi todos los
    defectos que nombraron eran de 0.2.3): los cobertizos junto a la vía «son
    cubos grises lisos, sin tejado» (dos jueces, en las tiras de velocidad);
    «dos cubos blancos lisos en el campo» en Kiyomizu al atardecer (uno);
    muaré en las bandas de las parcelas a media distancia en tres CCTV (uno);
    las tiras de lucernario casi quemadas en dos CCTV (uno); torres lejanas
    «como fantasmas» a la derecha en Takayama (una); y en Dōtonbori de noche,
    frente a la tanda 2, que el neón «son rectángulos planos, sin letras, sin
    halo y sin reflejo en el suelo» (los siete lo piden; dos prefirieron la
    tanda 2).
32. **Las capturas de `docs/art-0.2.4/after/` y las trece de vista amplia se
    regeneraron sobre el árbol con los arreglos**; las referencias del mundo se
    re-capturaron (la franja de valla cambia tras los andenes) y dos cargas
    limpias coinciden. 904 tests, tipos limpios, build de Pages correcto.

## 7. Después de la ronda 2 del panel: arreglos, coste del árbol final y sesión a ciegas 8

La ronda 2 (`aceptacion-tanda4.md`) dio siete 8 sin bloqueos y una lista corta
de cosas que arreglar antes de publicar «si era barato». Lo que se hizo
(`d607d05` y el commit que trae esta sección):

- `buildMs.nearRow` y `buildMs.parcels` en el PerfLog de producción.
- Las piezas fundidas de la franja de valla bajan su albedo de noche con los
  farolillos (`?rownight=off` en ese commit; desde la quinta tanda,
  `?nearrownight=off`): Kiyomizu 18:45, cobertizo 83 → 14 sobre un
  suelo de 12 en el recorte del integrador (Yui había medido 71 en esa pieza;
  fuente: `docs/rc/rc-0.2.4/franja-noche.json`); 蔵 de Takayama a las 21:30, 142 → 67 junto a un andén a 79. En
  invierno no (la nieve no toma multiplicador de noche).
- El docstring de `City.retargetSigns` dice lo que hace.
- **No se hizo, por no ser barato, y queda declarado**: el tejado visible de
  los 物置 y las ventanas encendidas de las casas de la franja; la línea de
  visión a la torre roja de Kamakura; el 畑 junto al andén de Tokio.

**Coste repetido sobre el árbol final** (`docs/rc/rc-0.2.4/cost-table-tanda4.json`,
ya con las sumas crudas): `__table()` de 66 poses — los mismos draws que la
tabla de `d73a2c4` en las 66, 132 triángulos menos en todas, sombra y texturas
idénticas, las mismas 155 claves de programa (0 nuevas, 0 desaparecidas).
Contra la candidata publicada: draws −2…0, triángulos +38.024…+53.104. GPU de
cabina a mediodía, intercalada ×3: **+11 % a +12 %** sobre la candidata en las
dos medidas (antes y después de los arreglos); la dispersión entre pasadas
idénticas (8 % y 16 %; la primera pasada de la segunda medida corrió con
catorce agentes arrancando) no deja resolver nada más fino.

**Pruebas sobre el árbol final**: `npx tsc --noEmit` limpio, `npm test` 906 de
906 (905 antes del arreglo del §7.2), `npm run build` en verde, `?canon&checkWorld` 8 de 8 en dos cargas.

### 7.1 Sesión a ciegas 8 — sobre el árbol que se publica

Los arreglos posteriores a la sesión 7 cambiaron las imágenes: la franja de
valla es un paseo con un solo flujo por lado, y la regla de detrás del cartel
del maquinista la re-repartió ENTERA (no solo en Dōtonbori). Así que en lugar
de publicar cifras votadas sobre otro árbol, la prueba se repitió completa:
mismos siete perfiles en instancias sin contexto, mismo protocolo, parejas
rebarajadas con otra semilla. Claves y resultados: `ciego-0.2.4-sesion-8/` y
`-sesion-8-amplia/`.

| Corrida | Sesión 7 (antes de los arreglos) | **Sesión 8 (árbol final)** |
|---|---:|---:|
| Vista clásica — preferencias | 91 / 0 / 0 | 91 / 0 / 0 |
| Vista clásica — magnitud mediana | 22 | **25** |
| Vista amplia — preferencias | 91 / 0 / 0 | 91 / 0 / 0 |
| Vista amplia — magnitud mediana | 28 | **25** |

| Pose | Clásica s7 | Clásica s8 | Amplia s7 | Amplia s8 |
|---|---:|---:|---:|---:|
| enoshima-exterior-day | 30 | 30 | 30 | 28 |
| tokyo-platform-cctv | 30 | 30 | 35 | 30 |
| nagoya-cab-day | 25 | 30 | 32 | 30 |
| nara-cab-day | 22 | 25 | 30 | 28 |
| dotonbori-cab-night | 25 | 25 | 30 | 30 |
| nagoya-cab-night | 25 | 25 | 30 | 30 |
| tokyo-cab-day-4x3 | 20 | 25 | 30 | 25 |
| kamakura-cab-day-4x3 | 20 | 22 | 30 | 25 |
| nishiki-cab-day | 18 | 20 | 25 | 22 |
| fukuoka-cab-day-4x3 | 18 | 20 | 22 | 22 |
| kiyomizu-exterior-dusk | 20 | 20 | 18 | 22 |
| takayama-cab-day-4x3 | 18 | 20 | 22 | 22 |
| susukino-cab-day | 16 | 18 | 20 | 20 |

**Cómo leerlo.** El build publicado vale **×2,5** frente a 0.2.3 a ciegas, con
la vista clásica y con la amplia. Entre dos sesiones del mismo instrumento
la mediana se mueve ±3 (22 → 25 en la clásica, 28 → 25 en la amplia), así que
**la sesión 8 no confirma que la vista amplia gane a la clásica**: la «palanca
del encuadre» que sugería la sesión 7 queda sin demostrar. No es ×3 ni ×4.

| Lectura | Sesión 7 | Sesión 8 | ¿Pasa? |
|---|---|---|---|
| Estaciones del año | 7 de 7 | 7 de 7 | sí |
| Noche | 7 de 7 | 7 de 7 | sí |
| Velocidad | 7 de 7 | 7 de 7 | sí |
| Familias con el tren parado (≥ 5 de 6) | 7 de 7 | 7 de 7 | sí |
| Familias en el CCTV (≥ 9 de 12) | 6 de 7 | 5 de 7 | no del todo |
| Arranque: balasto y plantas | 7 de 7 | 7 de 7 | sí |
| Arranque: lado del sol | 4 de 7 | 3 de 7 | **no** |
| Orden de las horas, Nagoya | 2 de 7 | 0 de 7 | **no** |
| Orden de las horas, Takayama | 0 de 7 | 0 de 7 | **no** |

En la sesión 8 **ningún juez nombró ya cobertizos, cubos ni losas claras** en
el lado nuevo. Lo que nombran del lado nuevo: las horas diurnas casi
indistinguibles, el lado del sol en el arranque, la cara inferior de las
marquesinas casi negra y los nervios de la bóveda de Kamakura en el CCTV, los
cerezos como bolas sueltas, bandas de suelo con aspecto de muaré en dos CCTV,
y el pino cónico junto al andén de Tokio (conocido desde la candidata).

### 7.2 Revisión adversarial del código de los arreglos, y lo que encontró

Antes de publicar, cuatro revisores con lentes distintas (corrección y
determinismo, sombreador y GPU, cascarón y producción, tests y verdad de la
documentación) leyeron el diff `c2154f8..HEAD` y dos escépticos intentaron
refutar cada hallazgo. Cuatro sobrevivieron; ninguno refutado.

- **Real, arreglado.** El filtro que decía qué carteles de aproximación conoce
  el sombreador miraba el distrito de la estación más cercana, pero el
  material ruidoso lo reparten el tramo de SALIDA (torres de City), el POOL
  (lotes del tejido) y la zona (bloques de autor). Quedaban fuera los carteles
  de 100 de Karuizawa, Sendai y Otaru, con lotes ruidosos detrás (seis en
  Karuizawa, con la semilla por defecto). Ahora decide
  `cityFabricLayout.loudBehindBoard`: 18 carteles de 55, dentro del tope de 24.
  Un test nuevo cruza los carteles reales con los lotes reales del plan y
  falla con el filtro antiguo (comprobado por mutación).
- **Documentación, corregida.** «Hiroshima 2,80 → 3,27» era 3,31; y «83 → 14»
  frente al «71» de los comentarios del código era el mismo cobertizo en dos
  recortes: ahora los dos sitios dicen 71–83 y la medida tiene fichero.
- **Menores, corregidos.** `buildMs.nearRow` decía ~0 ms con `?nearrow=off`
  en vez de `null`; el test de la caja fijaba el gemelo de TS pero no el eje
  del GLSL; un aserto no podía fallar.
- Lo que comprobaron y está bien: el programa de fachada suma 86 vectores de
  uniform de vértice en sus tres arrays (el mínimo garantizado en WebGL 2 es
  256), no cambia su clave de caché ni el número de programas; el bucle nuevo
  solo corre en los materiales de distrito ruidoso; nada nuevo trabaja ni
  asigna por frame; nada nuevo lanza en producción; el build de tienda y el
  service worker no cambian.

**Tableros sobre el árbol final** (`tableros-tanda4.json`, columna
`arbolFinal`): contraste 163 de 170 sobre su suelo (las siete restantes derivan
entre 0,01 y 0,17); rótulos en el rect ampliado en 40 lecturas, ninguna en un
cartel de aproximación de la tabla. Medidos aparte, a 24 u del cartel de 100:
Karuizawa, Sendai y Fushimi 0 px; **Dōtonbori 52 px e Hiroshima 25–32 px de
neón lejano**, a más de 72 u del cartel (fuera de la caja; alargarla apagaría
el flanco izquierdo entero de la llegada). Es la misma clase que Haruto firmó
tras el cartel del maquinista (neón lejano, decenas de píxeles); se declara.

El arreglo de los carteles no toca ninguna de las trece poses de la prueba a
ciegas: capturadas con y sin él, nueve son idénticas píxel a píxel y las otras
cuatro cambian entre 33 y 264 píxeles de ~300.000 (animación). El ×2,5 de la
sesión 8 es del árbol que se publica.
