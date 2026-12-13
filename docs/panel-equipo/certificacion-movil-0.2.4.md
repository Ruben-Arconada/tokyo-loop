# Certificación móvil física — Japan Loop 0.2.4 (PENDIENTE)

**Estado: SIN CORRER.** Ninguna sonda física ha corrido sobre la release
candidate 0.2.4. Todo el coste que figura en los documentos es de escritorio, y
el coste de escritorio no certifica un teléfono. Esta hoja es el encargo que el
equipo le deja a Rubén y el sitio donde se apuntará el resultado.

Hasta que las dos sondas hayan corrido sobre el commit publicado:

- 0.2.4 es **release candidate**, no versión final, y no se empaqueta para
  tiendas (Lena);
- ningún texto ni pantalla dice «×3» ni «×4» (regla del acta, §2.5).

## Qué correr

Las dos sondas se corren **dos veces**: con la vista de cabina clásica (la de
por defecto) y con la amplia (Pausa → Vista de cabina → Amplia). El panel
recomienda la amplia por defecto solo si pasa las dos (los siete, ronda 2 de
aceptación de la cuarta tanda): es la palanca que queda, ×2,2 → ×2,8 a ciegas.

En el iPhone, con la PWA instalada desde la URL de siempre y **con el sonido
activo** (no en silencio: lo pide Diego). Las herramientas de tester se activan
con siete toques en menos de cuatro segundos sobre la línea de versión de
«Acerca de». Después, Pausa → Rendimiento:

1. **«🌿 Prueba gráfica»** — la nocturna (invierno, ventisca, 22:00).
2. **«☀️ Prueba de mediodía»** — 13:00, despejado, con pase de sombra.

Apunta la versión y el commit que muestra Inicio/Pausa: una sonda solo vale
para el commit que la corrió.

## Qué mirar y apuntar

| Qué | Dónde | Umbral |
|---|---|---|
| FPS medio, p95, frames > 33 ms, pausas largas | informe de la sonda | como 0.2.3: ≈ 60 FPS, p95 ≤ 18,5 ms, sin deriva entre mitades |
| Temperatura al acabar | la mano | templado; anota si calienta más que 0.2.3 |
| Si el arranque tarda más que en 0.2.3 | a ojo | el tejido y el horneado de cabina se construyen al arrancar |
| `buildMs` de la cabecera del PerfLog (horneado de cabina, tejido, bosquetes, cordillera y, desde la cuarta tanda, `nearRow` y `parcels`) | informe de la sonda | horneado ≤ 5 ms deseable; > 25 ms, `cabbake` vuelve a legacy (Marco); > 50 ms, deuda de arranque (Lena). `nearRow` > 150 ms → `?nearrow=off` sube a primer peldaño; `parcels` > 1.000 ms → `?parcels=off` (Sam). En escritorio: ≈ 73 ms y ≈ 290 ms |
| Fusibles en la cabecera del PerfLog | informe de la sonda | por defecto no lista ninguno; si pruebas con `?fabric=off`, debe aparecer |
| p95 de `f:audio` y suma de `a:*` | informe de la sonda | ≤ candidata publicada + 10 % (Diego) |
| Reapertura en modo avión tras cerrar la PWA | a mano | abre desde la copia |

## Lo que hay que ESCUCHAR mientras corre (filas P1 de Diego)

- **Llegada a Dōtonbori de noche**: el anuncio suena a unos 260 u; para
  entonces los rótulos y la estación ya tienen que estar a la vista (lo están
  desde ~300 u).
- **Nagoya de noche, «empieza a llover»**: el suelo se oscurece cuando empieza
  el sonido de la lluvia, no antes ni después.
- **Nagoya de noche, «escampa»**: el suelo se aclara sin dar un salto.
- **Portal del túnel, entrada y salida**: la cabina se oscurece en el mismo
  instante que antes; la reverberación la sigue con medio segundo de retraso, a
  propósito.
- **Paso a nivel**: la campana suena con la barrera ya a la vista.

- **Quinta tanda — el rumor de calle (Diego):** llegando a Susukino y a
  Nishiki, con gente en las aceras, ¿se oye un murmullo de calle bajo, que no
  tapa el aviso ni la melodía, y que calla en el túnel y detrás del menú de
  pausa? (En Nishiki puede no oírse aunque se vea gente: está apuntado.)

## Si una sonda suspende

Se apaga UN fusible cada vez y se repite la sonda. En una PWA instalada la URL
no llega, así que la repetición se hace en Safari **sin instalar**, con
`?tester=1` y el fusible:

0. **Cuarta tanda, antes que nada.** Si corrías con la vista amplia, vuelve a
   la clásica (Pausa → Vista de cabina). Si suspende la sonda NOCTURNA:
   `?tester=1&fabrictall=off` y, si no basta, `&facadefam=off`. Si suspende la
   de MEDIODÍA: `?tester=1&parcels=off` y, si no basta, `&nearrow=off`.
0b. **Quinta tanda, después de lo anterior.** Lo que se publica encendido no
   cuesta más GPU de escritorio que la entrega anterior, así que va detrás de
   los fusibles de la cuarta. De noche: `&sode=off` (halos y charcos son
   sobredibujo) y luego `&street=off`. De día: `&street=off` y luego
   `&facdepth=off`. NO apagues `facstatic` ni `parcelfast`: son optimizaciones
   y apagarlas cuesta. Apunta también `buildMs.street` de la cabecera del
   PerfLog (≈ 100 ms en escritorio; ningún teléfono lo ha medido y el equipo
   no le ha puesto umbral todavía).
1. `?tester=1&fabric=off` — el tejido urbano (y, cuando existan, las calles).
   Si con esto pasa, el defecto de `fabric` pasa a apagado en el commit
   siguiente, **sin revertir código**. Es el compromiso con el que el panel de
   aceptación dejó salir el tejido encendido (punto 6).
2. `?tester=1&cabbake=legacy&cabceil=legacy` — la cabina de la candidata.
3. La escalera de siempre (acta C2): `sky=lite` → `terrain=lite` y
   `groundtone=off` → `air=legacy` → `dpr=1.5` → y solo al final
   `frame=legacy`.

No son peldaños: `kanban=off` (pone a cero un uniform; no ahorra fragmentos),
la cadencia de sombras (vetada) y `quality=low` (apaga varias cosas a la vez).

## Resultado

| Sonda | Versión · commit | Dispositivo | FPS medio | p95 | > 33 ms | Temperatura | buildMs | Dictamen |
|---|---|---|---:|---:|---:|---|---|---|
| Nocturna | — | — | — | — | — | — | — | sin correr |
| Mediodía | — | — | — | — | — | — | — | sin correr |

## Otras pruebas que solo pueden hacer personas

- La de Lena: móvil en apaisado a 30 cm, 3 s por imagen, ≥ 10 observadores con
  5 de fuera del equipo; «después» gana en ≥ 90 % de los pares.
- Los vídeos de acabado de Yui con ojos humanos (aquí se sustituyeron por
  series de fotogramas medidas).
- La lectura del japonés de la ficha por una persona nativa.

## Después de las sondas: lo que la quinta tanda dejó apagado

Si las dos sondas pasan con margen, estas tres cosas existen, están probadas
y esperan solo ese dato (se prueban en Safari sin instalar, con el fusible en
la URL):

- `?rowlife=on&rownight=on` — las casas junto a la vía vestidas y, de noche,
  con las paredes oscuras y las ventanas encendidas (≈ +3 % de GPU de
  escritorio; es lo que gustó de Nagoya de noche).
- `?lots=on` — solares con uso, y sin el 畑 junto a la terminal de Tokio
  (≈ +5 %).
- `?facreveal=on` — ventanas con hueco y carpintería en las torres (+6 % en
  paradas de ciudad).

