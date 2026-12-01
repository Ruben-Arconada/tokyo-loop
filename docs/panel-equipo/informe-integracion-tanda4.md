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

**Pruebas**: `npx tsc --noEmit` limpio, `npm test` 901 de 901, `npm run build`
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
