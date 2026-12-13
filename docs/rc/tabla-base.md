# Tabla base de coste — imagen de 0.2.3 (`5fd2cbf`)

Línea base contra la que se miden las puertas de coste de la release candidate
«gráficos ×4» (acta, §2.4): **por pose, nunca de media**. Once estaciones × tres
cámaras × mediodía (13:00) y noche (22:00), a 300 u del andén, primavera,
despejado, reloj en pausa.

| | |
|---|---|
| Build | `rc/b1-instrumentos` = `5fd2cbf` + instrumentos. Sin cambio visible: `?canon&checkWorld` da 8/8 idéntico a `worldReferences.ts` |
| Fecha | 2026-11-30 |
| Máquina | Apple M2 Pro · `ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro)` · Chromium 156 embebido |
| Formato | 800×370 CSS, DPR 2 → búfer 1600×740 · servidor de desarrollo (`npm run dev`) |
| Receta | carga limpia de `?canon&capture`, y en consola `await __table()` (ver [INSTRUMENTOS.md](INSTRUMENTOS.md)) |
| Datos | [base-5fd2cbf/cost-table.json](base-5fd2cbf/cost-table.json) — filas y las tres pasadas de GPU |

## Cómo leer cada columna

- **Draws / Triángulos**: el fotograma tal como lo pinta el juego en esa pose,
  con el pase de sombra dentro **solo si el sol proyecta** («Sombra activa»). De
  noche el sol no proyecta, así que la fila de las 22:00 no paga ese pase.
- **Sombra (draws / tri)**: el pase de sombra **por diferencia** — el mismo
  fotograma con `sunLight.castShadow` forzado a sí y a no, restados. Es lo que
  cuesta el pase en esa pose *cuando corre*; por eso también tiene valor de
  noche. Esta es la cifra de la puerta «≤ 20 draws y ≤ 70k triángulos».
- **Programas**: programas de shader enlazados, **acumulados** en el orden de
  las filas (estación → hora → cámara) desde una carga limpia. No es un coste
  por pose: un programa enlazado para una fila anterior sigue ahí.
- **Texturas GPU (MiB)**: bytes de textura **subidos a la GPU**, por inventario
  (`ancho × alto × bytes/píxel`, × 4/3 si lleva mipmaps), también acumulados:
  la tablilla de una estación se sube la primera vez que se ve. El total que
  referencia la escena, subido o no, es de 110,3 MiB.
- **GPU (ms)**: `EXT_disjoint_timer_query_webgl2`, el **mínimo** de 15 muestras
  por pasada y de **tres pasadas** en carga limpia. Ver la advertencia de abajo
  antes de usarla en una puerta.
- **CPU render (ms)**: mediana del tiempo bloqueado dentro de
  `renderer.render()` — lo que el PerfLog llama `renderMs`. La resolución del
  reloj del navegador es de 0,1 ms.

## Resumen

| Magnitud | Mínimo | Máximo | Puerta de la RC (§2.4) |
|---|---:|---:|---|
| Draws a mediodía | 122 | 234 | ≤ 0,90× por pose |
| Draws de noche | 89 | 201 | diferencia ≤ 0 por pose |
| Triángulos a mediodía | 628.898 | 724.216 | ≤ 0,75× por pose y ≤ 520k |
| Triángulos de noche | 443.632 | 540.446 | ≤ 0,85× por pose |
| Pase de sombra, draws | 31 | 47 | ≤ 20 |
| Pase de sombra, triángulos | 182.262 | 205.986 | ≤ 70k |
| GPU en cabina, mediodía (ms) | 0,71 | 0,80 | ≤ 1,00× por pose |
| GPU en cabina, noche (ms) | 0,56 | 0,65 | ≤ 1,10× por pose |
| Programas tras las 66 poses | 70 (primera) | 107 (última) | ≤ base + 6 tras la secuencia |
| Texturas en GPU tras las 66 poses (MiB) | 65,8 (primera) | 109,6 (última) | ≤ base − 30 MiB si PRE-5 pasa |

Lo que la tabla confirma de las estimaciones del acta: el pase de sombra es de
**31–47 draws y 182–206k triángulos** en todas las poses (se estimó «≈34 / 187k»
leyendo código); las 30 tablillas de estación son **60 MiB** de los 110
(`station-landmarks/map`: 30 × 1024×384 con mipmaps).

## ⚠️ La columna de GPU es indicativa, no una vara de medir

Los contadores (draws, triángulos, sombra, programas, MiB) son **idénticos en
las tres pasadas**, fila por fila. El tiempo de GPU no:

- Dentro de una misma medida las 15 muestras se agrupan en ±2 %.
- Entre pasadas, la **misma pose** cae en mesetas distintas — para un mismo
  fotograma se vieron ≈ 0,74, 0,99, 1,17 y 2,03 ms. Es la GPU ajustando su
  frecuencia a una carga que, a 1 ms por fotograma, casi no existe. Diferencia
  entre la pasada más rápida y la más lenta de cada fila: **mediana 31 %,
  percentil 90 67 %, peor caso 115 %**.
- Por eso la tabla da el mínimo de tres pasadas (nada hace que un fotograma
  termine antes de tiempo, así que el mínimo es lo más parecido a «a plena
  frecuencia»), y por eso una puerta de «≤ 1,00× base» **no se puede decidir
  comparando una medida de la candidata con este número**. Hay que medir base
  y candidata **en la misma sentada, alternándolas, varias pasadas cada una**, y
  comparar mínimos — la regla que el proyecto ya aplica a la térmica del móvil.
  La bandera `?…=legacy` de cada cambio es lo que lo permite sin cambiar de
  rama.

## Qué falta en esta tabla

- **p95 de `f:audio`** (lo pide el acta): sale de un PerfLog de una vuelta
  conducida con sonido, no de poses quietas. Pendiente de la sonda física.
- **Android y gama media**: no medido.
- Las cifras son de escritorio y del servidor de desarrollo. Ninguna debe
  aparecer en las notas de versión.

## Tabla

| Pose | Draws | Triángulos | Sombra activa | Sombra (draws) | Sombra (tri) | Programas | Texturas GPU (MiB) | GPU (ms) | CPU render (ms) |
|---|---:|---:|:---:|---:|---:|---:|---:|---:|---:|
| tokyo-cab-1300 | 170 | 699.736 | sí | 32 | 183.274 | 70 | 65,8 | 0,76 | 0,60 |
| tokyo-exterior-1300 | 122 | 628.898 | sí | 34 | 185.842 | 71 | 68,1 | 0,85 | 0,40 |
| tokyo-platform-1300 | 195 | 724.216 | sí | 32 | 184.346 | 71 | 78,2 | 0,92 | 0,60 |
| tokyo-cab-2200 | 139 | 517.038 | no | 31 | 183.106 | 90 | 78,2 | 0,61 | 0,40 |
| tokyo-exterior-2200 | 89 | 443.632 | no | 34 | 185.974 | 90 | 78,2 | 0,71 | 0,30 |
| tokyo-platform-2200 | 164 | 540.446 | no | 32 | 184.346 | 90 | 78,2 | 0,80 | 0,50 |
| susukino-cab-1300 | 195 | 720.748 | sí | 32 | 182.918 | 94 | 78,2 | 0,80 | 0,60 |
| susukino-exterior-1300 | 132 | 697.972 | sí | 34 | 185.486 | 94 | 78,2 | 0,97 | 0,50 |
| susukino-platform-1300 | 234 | 700.444 | sí | 34 | 185.486 | 94 | 88,8 | 0,93 | 0,70 |
| susukino-cab-2200 | 164 | 538.406 | no | 32 | 182.918 | 94 | 88,8 | 0,65 | 0,40 |
| susukino-exterior-2200 | 99 | 513.062 | no | 34 | 185.486 | 94 | 88,8 | 0,82 | 0,30 |
| susukino-platform-2200 | 201 | 515.534 | no | 34 | 185.486 | 94 | 88,8 | 0,79 | 0,60 |
| nishiki-cab-1300 | 197 | 691.284 | sí | 33 | 184.278 | 94 | 88,8 | 0,77 | 0,60 |
| nishiki-exterior-1300 | 130 | 669.100 | sí | 35 | 186.846 | 94 | 88,8 | 0,96 | 0,50 |
| nishiki-platform-1300 | 194 | 685.120 | sí | 35 | 187.198 | 94 | 88,8 | 0,92 | 0,60 |
| nishiki-cab-2200 | 165 | 507.582 | no | 33 | 184.278 | 94 | 88,8 | 0,61 | 0,40 |
| nishiki-exterior-2200 | 96 | 482.830 | no | 35 | 186.846 | 94 | 88,8 | 0,82 | 0,30 |
| nishiki-platform-2200 | 160 | 498.498 | no | 35 | 187.198 | 94 | 88,8 | 0,81 | 0,40 |
| nara-cab-1300 | 203 | 680.596 | sí | 33 | 184.630 | 94 | 88,8 | 0,75 | 0,60 |
| nara-exterior-1300 | 136 | 673.376 | sí | 36 | 187.918 | 94 | 88,8 | 0,92 | 0,50 |
| nara-platform-1300 | 226 | 681.952 | sí | 35 | 187.198 | 98 | 93,0 | 0,89 | 0,70 |
| nara-cab-2200 | 171 | 496.542 | no | 33 | 184.630 | 98 | 93,0 | 0,61 | 0,50 |
| nara-exterior-2200 | 101 | 486.034 | no | 36 | 187.918 | 98 | 93,0 | 0,79 | 0,30 |
| nara-platform-2200 | 192 | 495.330 | no | 35 | 187.198 | 99 | 93,0 | 0,77 | 0,50 |
| takayama-cab-1300 | 215 | 688.232 | sí | 33 | 199.090 | 99 | 93,0 | 0,77 | 0,60 |
| takayama-exterior-1300 | 132 | 688.376 | sí | 35 | 201.658 | 99 | 93,0 | 0,94 | 0,40 |
| takayama-platform-1300 | 222 | 699.492 | sí | 37 | 205.986 | 99 | 95,0 | 0,89 | 0,60 |
| takayama-cab-2200 | 183 | 489.718 | no | 34 | 202.690 | 99 | 95,0 | 0,63 | 0,50 |
| takayama-exterior-2200 | 98 | 487.294 | no | 35 | 201.658 | 99 | 95,0 | 0,80 | 0,30 |
| takayama-platform-2200 | 186 | 494.082 | no | 37 | 205.986 | 99 | 95,0 | 0,76 | 0,50 |
| kiyomizu-cab-1300 | 222 | 694.950 | sí | 35 | 203.418 | 99 | 95,0 | 0,73 | 0,60 |
| kiyomizu-exterior-1300 | 153 | 693.368 | sí | 37 | 205.986 | 99 | 95,0 | 0,94 | 0,50 |
| kiyomizu-platform-1300 | 192 | 698.370 | sí | 37 | 205.986 | 99 | 95,0 | 0,88 | 0,60 |
| kiyomizu-cab-2200 | 188 | 492.108 | no | 35 | 203.418 | 99 | 95,0 | 0,59 | 0,50 |
| kiyomizu-exterior-2200 | 117 | 487.958 | no | 37 | 205.986 | 99 | 95,0 | 0,81 | 0,40 |
| kiyomizu-platform-2200 | 156 | 492.960 | no | 37 | 205.986 | 99 | 95,0 | 0,77 | 0,40 |
| fukuoka-cab-1300 | 177 | 650.996 | sí | 33 | 183.126 | 99 | 95,0 | 0,71 | 0,50 |
| fukuoka-exterior-1300 | 127 | 650.752 | sí | 35 | 185.694 | 99 | 95,0 | 0,93 | 0,40 |
| fukuoka-platform-1300 | 180 | 656.356 | sí | 35 | 185.694 | 99 | 95,0 | 0,88 | 0,60 |
| fukuoka-cab-2200 | 145 | 468.446 | no | 32 | 182.262 | 99 | 95,0 | 0,56 | 0,40 |
| fukuoka-exterior-2200 | 93 | 465.634 | no | 34 | 184.830 | 99 | 95,0 | 0,79 | 0,30 |
| fukuoka-platform-2200 | 146 | 471.238 | no | 35 | 185.694 | 99 | 95,0 | 0,75 | 0,40 |
| nagoya-cab-1300 | 193 | 652.988 | sí | 37 | 182.714 | 99 | 97,0 | 0,72 | 0,60 |
| nagoya-exterior-1300 | 136 | 654.216 | sí | 39 | 185.282 | 99 | 97,0 | 0,92 | 0,50 |
| nagoya-platform-1300 | 222 | 659.810 | sí | 39 | 185.282 | 104 | 107,6 | 0,88 | 0,60 |
| nagoya-cab-2200 | 157 | 470.850 | no | 37 | 182.714 | 104 | 107,6 | 0,57 | 0,40 |
| nagoya-exterior-2200 | 98 | 469.510 | no | 39 | 185.282 | 104 | 107,6 | 0,78 | 0,30 |
| nagoya-platform-2200 | 184 | 475.104 | no | 39 | 185.282 | 107 | 107,6 | 0,77 | 0,50 |
| dotonbori-cab-1300 | 202 | 654.502 | sí | 45 | 182.930 | 107 | 107,6 | 0,71 | 0,60 |
| dotonbori-exterior-1300 | 144 | 655.622 | sí | 47 | 185.498 | 107 | 107,6 | 0,91 | 0,50 |
| dotonbori-platform-1300 | 220 | 712.134 | sí | 33 | 185.210 | 107 | 109,6 | 0,92 | 0,60 |
| dotonbori-cab-2200 | 158 | 472.148 | no | 45 | 182.930 | 107 | 109,6 | 0,56 | 0,40 |
| dotonbori-exterior-2200 | 98 | 470.700 | no | 47 | 185.498 | 107 | 109,6 | 0,76 | 0,30 |
| dotonbori-platform-2200 | 188 | 527.500 | no | 33 | 185.210 | 107 | 109,6 | 0,79 | 0,50 |
| kamakura-cab-1300 | 214 | 703.122 | sí | 33 | 183.574 | 107 | 109,6 | 0,77 | 0,60 |
| kamakura-exterior-1300 | 155 | 653.982 | sí | 35 | 186.142 | 107 | 109,6 | 0,93 | 0,50 |
| kamakura-platform-1300 | 195 | 704.162 | sí | 35 | 186.142 | 107 | 109,6 | 0,92 | 0,60 |
| kamakura-cab-2200 | 182 | 520.124 | no | 33 | 183.574 | 107 | 109,6 | 0,61 | 0,50 |
| kamakura-exterior-2200 | 121 | 468.416 | no | 35 | 186.142 | 107 | 109,6 | 0,79 | 0,40 |
| kamakura-platform-2200 | 161 | 518.596 | no | 36 | 186.562 | 107 | 109,6 | 0,78 | 0,40 |
| enoshima-cab-1300 | 195 | 698.078 | sí | 33 | 183.574 | 107 | 109,6 | 0,74 | 0,60 |
| enoshima-exterior-1300 | 151 | 653.974 | sí | 35 | 186.142 | 107 | 109,6 | 0,91 | 0,50 |
| enoshima-platform-1300 | 186 | 702.602 | sí | 35 | 186.142 | 107 | 109,6 | 0,91 | 0,50 |
| enoshima-cab-2200 | 163 | 515.080 | no | 34 | 183.994 | 107 | 109,6 | 0,58 | 0,40 |
| enoshima-exterior-2200 | 117 | 468.408 | no | 36 | 186.562 | 107 | 109,6 | 0,77 | 0,30 |
| enoshima-platform-2200 | 152 | 517.036 | no | 36 | 186.562 | 107 | 109,6 | 0,78 | 0,40 |
