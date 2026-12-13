# Instrumentos de la release candidate «gráficos ×4»

Tren 0 del acta: lo que hace falta para que un «antes / después» sea el mismo
sitio, a la misma hora, y para que el coste se mida por partes. **Solo en
desarrollo** (`npm run dev`): el bundle de producción no lleva ni el código ni
un chunk vacío. Sin cambio visible y sin cambio de hash.

Código en `src/dev/`. Lo que tiene aritmética tiene test en `test/`
(`capturePoses`, `frameStats`, `textureInventory`, `gfxFlags`).

## 1. Arnés de captura

```js
await window.__harness                      // el arnés se carga un instante después de la página

__pose({ station: 'nagoya', distance: 300, camera: 'cab',
         hour: 13, season: 'spring', weather: 'clear', hud: false })
__pose('B-nagoya-1300')                     // una pose base, por su id
__shot()                                    // data URL PNG del canvas
__stats()                                   // estadísticos de los rectángulos estándar
__stats([{ name: 'suelo', x0: 0, y0: 0, x1: 1, y1: 0.33 }])
__frameDiff()                               // media de |Δluma| contra la llamada anterior
__advance(1, { speedKmh: 80 })              // N pasos de simulación y un fotograma
__baseline()                                // todas las poses base del formato de la ventana
__release()                                 // devuelve el juego como estaba
```

Y lo mismo por URL, para pestañas donde nadie teclea:

```
/?canon&capture&pose=B-nagoya-1300
/?canon&capture&pose=station:nara,distance:120,hour:16.5,camera:exterior,hud:off
/?canon&capture&pose=E-tokyo-cctv&shot&measure
```

El resultado queda en `<html>`: `data-pose` (pose aplicada + estadísticos),
`data-shot` (PNG), `data-measure`, `data-render-info`, y
`data-capture-harness="ready"` cuando el arnés está instalado. La automatización
suele correr en un mundo JS aislado que no ve `window.__pose`; los atributos sí.

### Qué hace una pose

1. Arranca el juego si estaba en la pantalla de inicio y **para el bucle de
   animación**. Los fotogramas se pintan a mano: `requestAnimationFrame` se
   congela en pestañas de automatización, y con el bucle vivo el tren rodaría
   cuesta abajo fuera de la pose. La física no corre nunca bajo una pose.
2. Reloj **en pausa** en la hora pedida; estación del año y clima fijados, con
   los frentes automáticos apagados, el techo de nubes ya asentado y los
   relámpagos anulados (caen con `Math.random()`).
3. Tren a `distance` unidades del marcador. `0` = parado en el andén, con la
   estación como destino (como durante toda la parada real). `state:
   'departed'` con distancia 0 es el primer fotograma del juego.
4. Cámara y mirada; `hud: false` oculta HUD, toasts, tarjetas y overlays.
5. 15 s de simulación de asentamiento (`settle`) y un paso de 1/60 s.

**Una pose no es una preferencia.** Todo lo que escribe en `localStorage` se
restaura; `__release()` devuelve hora, estación, clima, frentes y cámara.

### Campos de una pose

| Campo | Por defecto | |
|---|---|---|
| `station` | — | id (`nagoya`), nombre (`Fushimi Inari`), código (`JL17`) o índice desde 0 |
| `distance` | 300 | unidades antes del marcador; 0 = en el andén; negativo = pasado |
| `camera` | `cab` | `cab` · `exterior` · `platform` |
| `hour` | 13 | decimal: 18.75 = 18:45 |
| `season` / `weather` | `spring` / `clear` | |
| `hud` | `true` | |
| `state` | según distancia | `approach` · `stopped` · `departed` |
| `yaw`, `pitch` | reposo de cada vista | radianes |
| `speedKmh` | 0 | lo que marca el velocímetro; el tren no se mueve |
| `wetLinger` | 0 | segundos de carril mojado tras dejar de llover |
| `settle` | 15 | segundos simulados antes del fotograma |

Una pose que no se entiende **lanza**: un error de tecleo que cayera en «Tokyo
a mediodía» parecería una captura.

### Poses base

`BASE_POSES` (`src/dev/basePoses.ts`, `window.__poses`): las 48 del acta (§2.1).

| Bloque | Ids | |
|---|---|---|
| A (13) | `A-<nombre de la captura antigua>` | las de `before`, misma estación, cámara y hora |
| B (14) | `B-nagoya-0730` … `B-takayama-2130` | serie horaria en cabina |
| C (4) | `C-takayama-summer`, `-autumn`, `-winter`, `-blizzard-2200` | |
| D (1) | `D-tokyo-start` | fotograma de arranque |
| E (12) | `E-<estación>-stopped`, `E-<estación>-cctv` | parado en andén y cámara de estación |
| F (3) | `F-kiyomizu-exterior-1845`, `F-nagoya-exterior-1300`, `F-tokyo-cab-1600` | |
| P (1) | `P-ginza-cctv` | postes sobre el andén |

Cada una nombra su formato (800×370, o 640×480 las cuatro `-4x3`). **Una página
no puede cambiar el tamaño de su ventana**: quien conduce la sesión la pone a
800×370, llama a `__baseline()`, la pone a 640×480 y vuelve a llamar.

### Estadísticos

`__stats(rects)` lee el búfer con `gl.readPixels` (nada de JPEG) y da, por
rectángulo: `luma` (Rec.709 sobre los 8 bits tal como se ven), `sd`, `sd8`
(desviación tras reducir 8×), `rgb`, `sat`, `pctBright` (luma ≥ 110), `pctDark`
(< 60), `pctBurnt` (los tres canales ≥ 245), `pctClip` (algún canal ≥ 250),
`pctWarm` / `pctCool`, `hue12` y `pctInfoBlocks` (bloques 8×8 con desviación
propia ≥ 6).

- Se miden **píxeles CSS**: con DPR 2 el búfer se reduce 2×2 antes de medir,
  para que el mismo fotograma dé lo mismo a 1× y a 2× (71,2 y 71,4 de luma en
  la misma pose). `{ native: true }` lo desactiva.
- Espacios de un rectángulo: `windscreen` (0..1 sobre la luna que devuelve
  `CabInterior.windscreenNdc()`, origen abajo-izquierda; **por defecto en
  cabina**, para que la puerta mida el mismo trozo de mundo con el encuadre
  viejo y con el nuevo), `ndc` (−1..1, por defecto fuera de la cabina) y
  `screen` (0..1 desde arriba-izquierda, para trasladar las cajas en píxeles de
  las capturas antiguas: `x/800`, `y/370`).
- Rectángulos estándar (`window.__rects`): `windscreen`, `glass-centre` (70 %
  central), `glass-upper`, `glass-lower`, `desk` (lo que queda bajo la luna).
- Funciona con y sin `?capture`: pinta y lee en la misma tarea, antes de que
  el navegador pueda vaciar el búfer.

`__shot()` es el búfer tal cual. La cámara de andén se desatura con un filtro
CSS y la lluvia del cristal es un segundo canvas: `__shot({ composite: true })`
los aplica, pero los estadísticos son siempre del búfer.

### Repetibilidad (medida)

Dos pasadas en carga limpia de las 48 poses, 192 rectángulos: **161 idénticos**
y el peor a **0,16 de luma** (ventisca). El criterio del acta es ±1.

Lo que NO se puede fijar desde aquí: los **pasajeros** y la **lluvia** se
siembran con `Math.random()` al construir el juego, antes de que este módulo
exista, así que quién está en un andén y dónde cae cada copo cambian de una
carga a otra. Son las 17 poses que no salen idénticas (Takayama, que tiene el
andén en plano, las de cámara de estación y la ventisca). Sembrar
`Math.random` antes de `new Game(app)` cuando la URL lleve `?capture` lo
cerraría; es una línea fuera del bloque de desarrollo de `main.ts`.

## 2. Coste: `__measure()` y `__table()`

```js
const m = await __measure()   // para la pose actual
const rows = await __table()  // 11 estaciones × 3 cámaras × 13:00 y 22:00
```

`__measure()` devuelve una promesa (los resultados del temporizador de GPU solo
se pueden leer después de ceder el hilo) y no avanza la simulación:

| Campo | |
|---|---|
| `draws`, `triangles`, `lines`, `points` | el fotograma tal como se publica |
| `shadow.draws`, `shadow.triangles` | el pase de sombra **por diferencia**: `castShadow` forzado a sí y a no |
| `shadow.active` | si el pase corre en esta pose tal como se publica |
| `programs` | programas enlazados una vez pintada la pose |
| `programsAfterForcing` | tras forzar la sombra — es la huella del instrumento, no del juego |
| `geometries`, `textures` | recuentos de `renderer.info.memory` |
| `textureInventory` | bytes por inventario: total, lo subido a GPU, por grupo, y las mayores |
| `gpuMs` | `EXT_disjoint_timer_query_webgl2`; `null` si no existe (Safari) |
| `cpuRenderMs` | mediana bloqueada en `renderer.render()` |

Tres cosas que costó entender, las tres anotadas en el código:

- **Los programas tardan dos fotogramas en asentarse.** three construye los
  programas de profundidad del pase de sombra con el estado de luces del
  fotograma ANTERIOR. Tras cualquier cambio de iluminación, el siguiente
  fotograma aún enlaza cuatro más (68 → 72). Por eso pose y medida pintan dos
  veces antes de leer el contador.
- **El temporizador cuenta desde el envío.** Con fotogramas en cola delante,
  la espera se suma: 24 fotogramas seguidos «tardaban» 10–12 ms cada uno. Se
  vacía la cola antes de cada fotograma medido.
- **La GPU se ajusta a su carga.** Ver la advertencia de
  [tabla-base.md](tabla-base.md): `gpuMs` es el mínimo de las muestras y solo
  sirve para comparar dos builds en la misma sentada.

`__table()` hace **dos pasadas**: una que solo posa y anota las dos columnas
acumulativas (programas, MiB en GPU) como las haría crecer una sesión, y otra
que mide — porque medir enlaza variantes que el juego no tendría en ese punto.
Hay que lanzarla en carga limpia.

`data-render-info` (el de siempre, en dev) lleva ahora también `programs`,
`geometries` y `textures`.

## 3. Banderas

`src/game/gfxFlags.ts`: el objeto congelado `GFX`, leído una vez al arrancar.
Cada paquete gráfico añade ahí su bandera (campo, valor publicado en
`GFX_DEFAULTS`, lectura en `parseGfxFlags`); `activeGfxFlags()` lista sola las
que difieren de lo publicado.

- **`?dpr=N`** fuerza el pixel ratio del renderer (0,5–4). Solo en desarrollo o
  en modo tester (`?tester=1` / `yamanote-tester`); en cualquier otro caso se
  ignora. Para la sonda de holgura: `?dpr=2.6`. Las estrellas siguen
  dimensionándose con el DPR de la pantalla (`DayNightCycle.ts:266`).

## 4. PerfLog v6

La exportación lleva un bloque `head`:

```json
"head": { "muted": false, "frame": "legacy", "quality": "high", "flags": ["dpr=2.6"] }
```

`muted`, encuadre, nivel de calidad y banderas gráficas activas: las
condiciones que la RC puede cambiar. Un campo que la ejecución no declara sale
como `"n/d"` (o `null`), nunca con el valor de siempre. `shadowPass` /
`shadowFrames` **significan lo mismo** que en v5. Un log v5 no tiene cabecera:
no debe leerse como «todo por defecto».

`frame` y `quality` son hoy constantes en `Game.togglePerfRecording` (0.2.3
tiene un solo encuadre y un solo nivel); el paquete que añada el segundo de cada
uno sustituye el literal por el valor vivo.

## 5. Postes en los andenes

`test/platformClearance.test.ts`, con la Track real, las 30 estaciones, la
huella real (`PLATFORM_GEOM`) y la colocación que consumen los propios builders
(`src/game/poleLayout.ts`):

- **Catenaria**: 23 de 301 mástiles dentro de un andén ±1 u, en las 14
  estaciones de puerta derecha.
- **Servicios**: 21 de 218 postes, en las 16 de puerta izquierda.

El veredicto va marcado `todo`: falla, imprime el recuento y no rompe el
despliegue. Cuando se muevan los postes (cambia el hash), se quita el `todo` y
queda como contrato «0 postes dentro de la huella».
