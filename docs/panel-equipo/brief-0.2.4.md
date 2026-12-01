# Brief de revisión — Japan Loop 0.2.4 (release candidate «gráficos ×4»)

Fecha: 2026-12-01. Criterio fijo: **8 = publicar con orgullo**. Consenso solo
si los siete perfiles puntúan ≥ 8; no se regala el 8 ni se mueve la portería.

## Pregunta del pase

El encargo de Rubén: *optimizar, cazar bugs, mejorar los gráficos ×4 con el
equipo de acuerdo, y publicar esto como release candidate; elegir bien los
idiomas para iOS y Google Play.* El equipo firmó en el acta
(`acta-diseno-0.2.4.md`) que «×4» son **cuatro lecturas desde la cabina**, con
puertas numéricas (§2.2), vetos (§2.3) y presupuesto (§2.4):

1. *¿Qué veo?* — materia, valor y encuadre.
2. *¿Dónde estoy?* — identidad de distrito y de estación.
3. *¿Qué hora es?* — luz y aire.
4. *¿A qué velocidad voy?* — ritmo fuera de la vía.

La pregunta para cada juez: **¿pasa esta RC tu parte de las cuatro lecturas sin
romper un veto ni el presupuesto, y la publicarías con orgullo como candidata?**
El acta decía «con 3 de 4 se publica ×3»: di cuántas lecturas ves cerradas.

## Alcance (todo en `rc-0.2.4`, detalle en `docs/SISTEMAS-0.2.4.md`)

- **Bugs y solidez**: interpolación de render, horario por vueltas, andenes que
  se rellenan, audio (niveles por idioma, freno, pausa), cascarón de arranque y
  error, pausa al ocultar, service worker (cinco casos navegados de verdad),
  build de tienda, botón de puertas táctil, escala de la palanca.
- **Idiomas**: inglés (maestro), japonés y español, catálogo tipado, cambio en
  vivo. Investigación en `docs/tiendas/IDIOMAS.md`.
- **Lectura 1**: balasto visible, shader de terreno, tono de suelo por
  distrito, fachadas métricas, casas con vano y planta, encuadre apaisado,
  HUD apaisado, cabina primero en el orden de dibujo.
- **Lectura 3**: trayectoria solar a 35° N, luz con clave/relleno/rebote, hora
  azul, sombras ajustadas, aire (horizonte disuelto, bruma por altura), cúmulos
  con volumen, precalentamiento de shaders.
- **Lectura 2**: StationKit — 27 carcasas + 3 sustratos, seis familias, catorce
  siluetas, capa ferroviaria común (línea de borde, marcas de embarque, vallas
  de fin de andén, 駅名標 del maquinista), Tokio con dos cúpulas.
- **Lectura 4**: corredor ferroviario (valla, canaleta, postes hectométricos),
  postes fuera de los andenes, imagen estable en marcha.

Fuera de alcance por veto del acta: cambio de tone mapper, DPR adaptativo,
detección de dispositivo, cadencia de sombras por defecto, capa alta de nubes,
señales encendidas, reescritura de la catenaria.

## Datos medidos (canónico, 2026-12-01, Mac de desarrollo, 800×370)

Tabla de coste de 33 poses × mediodía y noche contra 0.2.3 (`5fd2cbf`):

| Puerta (§2.4) | Resultado |
|---|---|
| Draws a mediodía ≤ 0,90× por pose | ×0,66…×0,86 (media ×0,74); máximo absoluto 175 |
| Triángulos ≤ 0,75× y ≤ 520k | ×0,50…×0,55; máximo 394.976 |
| Draws de noche, diferencia ≤ 0 | ×0,72…×0,97 en las 33 poses |
| Pase de sombra ≤ 70k tri | 50,4k…64,6k (eran ≈ 185k) |
| Pase de sombra ≤ 20 draws | 11…23; **31 de 33 poses** lo cumplen. Fuera: cámara de andén de Nagoya (21: sus seis torres proyectan por separado) y exterior de Dōtonbori (23: el torii y los pinos de Fushimi, vecinos). Eran 39 y 47 |
| Texturas GPU ≤ base − 30 MiB | 109,6 → 30,0 MiB |
| Programas ≤ base + 6 (mismo barrido, sin precalentar) | 107 → 104 |
| Kit por estación (≤ 2 draws, ≤ 2.800 tri propios + ≤ 300 de capa común, 0 texturas, 0 luces) | 0 infracciones en las 30 |
| Corredor ≤ 4 draws y ≤ 3,5k tri en vista | ≤ 3 draws, ≤ 3.082 tri |

Otras medidas tomadas por los paquetes (cada una con su A/B por bandera):

- Parabrisas a 844×390: 24,9 % → 44,9 % de la pantalla; 0 px de HUD en el 70 %
  central del cristal.
- HUD apaisado con muesca: 22,5 % → 16,6 % de área bruta, 14,0 % ponderada por
  opacidad; todo objetivo táctil ≥ 44×44; texto mínimo 11 px.
- Cara al sol / cara en sombra en Takayama: 1,41 → 2,12 con la sombra legible;
  la sombra de un poste de 7 u gira 90° entre 10:30 y 16:00 y mide 4,5 u a
  mediodía de primavera (10,3 u en invierno; eran 0,4 u, bajo el poste).
- Muro genérico al sol: luma 29 → 111, desviación 1,8 → 18,5.
- Suelo de Nagoya y Takayama: separados > 25 unidades RGB (eran 6).
- Salto de luma en el horizonte: 63 → ≈ 1; tercio inferior de una torre lejana
  53 puntos más cerca de la niebla que el superior (eran 0).
- Color medio del parabrisas dentro del túnel de Otaru a las 13:00, a las
  17:30 y con tormenta: dentro de 2,3/255.
- Diferencia entre frames a 80 km/h de día: suelo 0,4–0,7/255; fachadas ≤ 2,8.
- Service worker: instalación, sin red, actualización, actualización
  interrumpida y conexión colgada (abre de la copia a los 3,0 s) — los cinco
  pasan navegando de verdad; las cachés de los proyectos vecinos sobreviven.
- `npm test`: 692/692; `tsc` y los dos sabores de build (Pages y tienda) en verde.
- Mundo canónico: re-capturado al cierre. Dos cargas limpias en dos navegadores
  distintos coinciden en los ocho valores, y el diff por grupos contra la tabla
  anterior lista solo lo declarado (carcasas, 16 pools legacy retirados,
  corredor, postes y cables, la vegetación y las casas que dejan sitio a las
  estaciones, el torii de Fushimi, el proxy de sombra del neón). Luz, aire,
  cielo, terreno, fachadas y casas no movieron ningún hash.
- Auditoría de encaje: 0 instancias del mundo dentro de una carcasa (eran 60),
  0 postes y 0 vanos de cable atravesando una estación (eran 6 y 19).

## Capturas obligatorias

`docs/art-0.2.4/before/` (0.2.3) y `docs/art-0.2.4/after/` (esta RC), mismas
trece poses y mismos nombres. Además, en `after/`:

1. `B-horas-nagoya-takayama.jpg` — siete horas desde la cabina (7:30, 10:30,
   13:00, 16:00, 17:30, 18:45, 21:30) en una estación densa y una tranquila.
2. `C-F-estaciones-del-ano.jpg` — Takayama en verano, otoño, invierno y ventisca
   nocturna; Kiyomizu exterior en la hora azul; Nagoya exterior; Tokio 16:00;
   Nara con lluvia.
3. `E-parado-y-cctv.jpg` — parado en el andén y cámara de andén en una estación
   por familia.
4. `30-estaciones-cabina-dia.jpg`, `30-estaciones-cabina-noche.jpg`,
   `30-estaciones-exterior.jpg` — las treinta, en el orden del anillo.
5. `hud-apaisado-en-marcha.jpg`, `hud-vertical-parado.jpg`.

Las capturas son del lienzo real (sin HUD, salvo las dos últimas) a 800×370,
el teléfono apaisado que juzga el acta; las `-4x3` a 640×480. La cámara de
andén es monocroma en el juego por un filtro CSS: en las hojas sale en color.

## Qué juzga cada perfil

- **Aiko** (dirección creativa): las cuatro lecturas en ≤ 3 s desde la cabina;
  el fotograma de arranque; que nada parezca de juguete.
- **Marco** (rendimiento): la tabla de coste contra el código; cero trabajo por
  frame nuevo; que cada fusible exista y funcione.
- **Yui** (arte): valor y paleta por distrito, jerarquía, que cada familia de
  estación se distinga y ninguna desentone junto a las tres autorales.
- **Diego** (sonido): que nada del pase gráfico rompa la sincronía de lo que
  suena (lluvia/raíl mojado, túnel, megafonía); lee `AudioEngine.ts`.
- **Haruto** (rigor ferroviario): tipologías de marquesina, gálibo, capa común
  de andén, postes, ningún símbolo religioso a < 20 u del borde del andén,
  ninguna marca real, acento saturado solo en downtown y youth.
- **Lena** (UX): HUD apaisado y vertical, idiomas, selector de calidad, modo
  tester fuera del camino del jugador; lee `UI.ts` y `style.css`.
- **Sam** (producción): cohesión, verdad de cada afirmación de este documento
  y si la etiqueta «×4» se puede declarar.

## Notas honestas

Lo que NO está demostrado o no se cumple, sin maquillar:

1. **Ningún teléfono ha medido esto.** Las dos sondas físicas (nocturna y la
   nueva de mediodía con pase de sombra) las tiene que correr Rubén en su
   iPhone. El acta condicionaba RC2 a que RC1 pasase sus sondas; se ha
   integrado todo en una sola candidata con un fusible por cambio y una
   escalera de fusibles escrita. Si una sonda falla, se apaga el peldaño, no se
   arregla con ítems vetados.
2. **Pase de sombra**: 31 de 33 poses ≤ 20 draws; dos no (21 y 23).
3. **Programas**: 104 en el barrido sin precalentar (107 en 0.2.3), pero el
   precalentamiento enlaza 140 al cargar a propósito, para que nada se enlace
   conduciendo. La puerta «≤ base + 6» se cumple con la misma vara de medir, no
   con la cifra bruta.
4. **Siluetas a 300 u**: las subvariantes de marquesina se distinguen bien a
   120 u; a 300 u, en un fotograma de 800×370, no siempre (condición C1).
   Se reforzó cumbrera y frontal en la familia terminal; no está medido con
   jueces.
5. **Área de HUD a 667×375**: pasa ≤ 16 % solo sin contar lo atenuado (15,7 %);
   ponderada 18,1 %, bruta 21,6 %. A 852×393 pasa ponderada (14,0 %).
6. **Cobertura de nubes**: la media cumple (≥ 10 % del cielo en «despejado»),
   pero depende de la fase de deriva: en Tokio a las 13:00 hay fotogramas con
   2,5–8 %.
7. **El cielo es más claro y menos saturado** que en 0.2.3 (la cúpula ya
   escribe en el mismo espacio que la niebla); los fotogramas clave no se han
   re-afinado. Desde la órbita exterior al atardecer la bruma de suelo es
   densa. De noche, las ventanas en movimiento dan una diferencia entre frames
   > 3/255 (es movimiento real, no hervor; mejora respecto a 0.2.3).
8. **Tabla de tono por estación** (Uji, Kōyasan, Nara): el acta (C13) decía
   «sin tabla nueva»; el paquete la necesitó porque comparten distrito con
   vecinas que debían verse distintas. Tres filas.
9. **Las pruebas de orden con jueces humanos** del acta (ordenar la serie de
   7 horas, los 3 clips de velocidad, acertar la familia en CCTV) no se han
   hecho con personas ni con vídeo: aquí solo hay fotogramas fijos. Juzgad la
   serie horaria en la hoja B.
10. **戸締 → 戸閉** en el testigo de puertas: sin tocar, pendiente de revisor
    nativo y de Rubén (acta §8.6).
11. **Las marcas de embarque** entran por defecto (`?boarding=off`): el acta
    (C10) dejaba la decisión a Rubén; se le eleva.
12. **No hay 停止位置目標** (marca física de parada) ni gamberros de detalle en
    las viñetas: props de pocos polígonos por presupuesto.
13. **Megafonía**: sigue siendo la de las voces del sistema de macOS. Es un
    bloqueante de TIENDA (licencia), no de esta candidata web; no se ha
    regrabado.
14. **Cámara exterior en estaciones de puerta derecha**: la cubierta tapa el
    tren, como en 0.2.3; ahora la cubierta es mayor.
15. Persiste el aviso deprecado `THREE.Clock`; no nace en este pase.
