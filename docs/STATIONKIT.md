# StationKit — cómo escribir una familia

RC2 «Estaciones y corredor», WP-K0. Una familia de estación es **un fichero**:
`src/game/stationkit/<familia>.ts`. No se toca nada más: `StationKit.ts` encuentra
los ficheros solo (`import.meta.glob`), el test los carga solo, y `City.ts`
retira los pools legacy de exactamente las estaciones que el fichero declara.
Plantilla completa y comentada: `src/game/stationkit/terminal.ts` (Tokyo).

## Las piezas

| Fichero | Qué es |
|---|---|
| `src/data/stationArt.ts` | familia, subvariante y silueta de las 30 (puro) |
| `src/game/stationKitRecipe.ts` | API de receta, fijaciones conservadas, helpers de mobiliario, semillas, capa ferroviaria común, tabla de pools retirados (puro) |
| `src/game/stationKitSubstrate.ts` | sustrato de Susukino, Nishiki y Nara (bajo su ArtPass; puro, del núcleo) |
| `src/game/stationKitContract.ts` | reglas, función de LOD, informe y `enforce` (puro) |
| `src/game/StationKit.ts` | ensamblado: piezas → mallas horneadas, LOD, niebla, uniforms |
| `src/game/ArtKit.ts` | `GeometryBatch({ finish: 'baked' })`, `makeArtKitSolidMaterial`, `artSeedTable` |
| `test/stationKitContract.test.ts` | ejecuta TODAS las recetas en las estaciones reales |

## Escribir una familia

```ts
export const family: StationKitFamilyModule = {
  family: 'market',                       // el nombre del fichero = la familia
  recipes: { koyasan: { anchors, lod0, lod1 }, … },
}
```

- **Marco local SIN signo**: `x` crece desde el eje de vía hacia el andén, `y`
  sobre la cabeza de carril (losa a 1,2), `+z` hacia la salida (la cabina para
  en z ≈ +27,5). El kit refleja las estaciones de puerta derecha.
- `b.box(centro, tamaño, color, opciones)` / `b.cylinder(...)`. Opciones:
  `rot` (Euler XYZ), `glow` (emite de noche en su color), `glass` (2.º draw),
  `snow` (sus caras de arriba nievan), `rest: 'slab' | 'ground'`,
  `role: 'roof' | 'column'`.
- Dados solo de `p.rng` (uno por estación; añadir una receta no resiembra a las
  vecinas). Suelo: `p.ground(x)`. Acento: `p.accent` (uno solo por cubierta).
- `anchors` (opcional, puro, sin dados): dónde cuelgan las 5 lámparas, las 2
  tablillas のりば, la tira LED (no quiet) o los 2 faroles (quiet). Por defecto,
  las posiciones de 0.2.3. Los helpers `addLampHousings`, `addHangingSignRods`,
  `addNameBoardMount`, `addLanternPosts`, `addBench`, `addClock` reponen el
  mobiliario de los 16 pools retirados.
- Subvariante = silueta (`FAMILY_SILHOUETTES`). La alegoría va en el edificio de
  viajeros y la viñeta de salida, nunca en la cubierta. Ninguna señal encendida.
- La **capa ferroviaria común** la pone el núcleo (ver abajo): no la dibujes.
  Si tu viñeta ya cierra un extremo del andén con una barandilla, el núcleo lo
  detecta y no pone su valla ahí; también puedes declararlo con
  `ownsEndFence: { arrival?, departure? }`.

## Capa ferroviaria común (EST-5 como geometría del kit, acta C10)

`addSlabReading` (stationKitRecipe.ts), añadida por `recordStation` a TODAS las
estaciones del plan (carcasas y sustratos), en el mismo draw sólido de LOD0 y
nada en LOD1. ≤ 300 tri por estación, presupuesto aparte de los 2.800 de la
familia (LOD0 real ≤ 3.100). `platform-slab`, la franja amarilla y el 点字 no se
mueven: son pools vivos.

- Línea blanca de borde sobre la albardilla, doblada por la cara del andén.
- 6 marcas de embarque (乗車位置) en `DOOR_ZS`: dos líneas que enmarcan cada cola.
  Bandera `?boarding=off` (veto de Rubén). Son pintura: 12 mm sobre la losa
  (sin polygon offset, que sería otro material) y el contrato no las cuenta
  como obstáculo (`PAINT_MAX`, 3 cm).
- Valla en cada extremo del andén salvo donde la receta ya lo cierra
  (`endFenceOwned`: ≥ 60 % del fondo cubierto a altura de barandilla).
- Un **segundo 駅名標 para el maquinista parado** (`DRIVER_BOARD`): el de z = +10
  queda 17,5 u detrás de la cabina. Está en el extremo de salida, de cara a la
  cabina, de 2,0 u porque el parabrisas no ve más de ~37° (medido a 800 × 370;
  `WINDSCREEN_CONE`, `STOPPED_EYE`). Su cara pintada es un segundo quad de la
  MISMA malla del rótulo en City (mismo material, misma residencia, mismo
  draw); el kit pone marco y poste. `checkDriverBoard` exige marco, que las
  cuatro esquinas caigan en el parabrisas desde ±0,6 u del eje y que nada lo tape.

## Sustrato bajo las tres carcasas autorales

Susukino, Nishiki y Nara (`shell: 'authored'`) reciben un plan `kind:
'substrate'` desde `stationKitSubstrate.ts`: se les retiran los 16 pools (era una
cubierta plana DEBAJO de la autoral) y el núcleo repone solo lo que la ArtPass
no da — marco y tirantes del rótulo, carcasa de cada lámpara, tirantes de las
のりば, carril de la tira LED (Susukino) o postes de farol (Nishiki, Nara),
banco, reloj y tótem — más la capa común. Un sustrato no tiene LOD1 ni
cubierta (`checkSubstrate`: nada de `role`, nada ancho por encima de las
cabezas). Las alturas de la estructura autoral están copiadas de
ArtPass021/023 en ese fichero: si una ArtPass mueve una viga, se mueve allí.
Fijaciones que se mueven: la tira LED de Susukino (de x = 1,4, sobre el tren, al
borde del andén), las lámparas de Nishiki y Nara (bajan bajo los cabios/la
riostra en las que estaban metidas) y los faroles de ambas (de z = ±24, dentro
de la cola de la puerta de ±23,6, a ±26,6). Los contratos art021/art023 no
cambian: el sustrato es malla del kit con su propio informe.

## Retirada de los 16 pools

`legacyPoolCounts(plan)` (puro) dice cuántas instancias necesita cada pool
retirable; City construye cada uno con exactamente ese tamaño y **no lo
construye** si es 0. Con las 27 recetas y los 3 sustratos ninguno existe: ni
draw, ni `InstancedMesh` vacío en el grafo, ni calentamiento. El test lo prueba
plantando recetas vacías para las 30; en desarrollo City comprueba que lo que
colocó es esa tabla.

## Lo que el test exige a cada estación (y a las 30 en conjunto)

1. Ventana de 3 paradas consecutivas (con la costura 29→0) sin silueta repetida.
2. Gálibo: nada a |x| < 2,2 por debajo de y = 7,2.
3. Voladizo ≤ 4,5 desde la fila de pilares (`role`), y ninguna cubierta sin pilares.
4. Colas de puerta (x 4,75–6,3, ±1,15 en cada `DOOR_ZS`) y jefe de estación libres.
5. CCTV: montaje libre, línea abierta a cada cola por delante, ≤ 12 % de la vista
   del andén tapada.
6. Apoyos: lo que baja de la losa o queda bajo junto a ella declara `rest` y toca
   `ground(x)` en cada esquina inferior.
7. Lámparas, tablillas, tira LED/faroles y rótulo cuelgan (o se apoyan) en el kit,
   ninguno queda dentro de una pieza; la expendedora conserva su sitio.
8. LOD0 ≤ 2 draws y ≤ 2.800 tri propios (+ ≤ 300 de capa común en el mismo draw);
   LOD1 1 draw, sin vidrio, ≤ 200 tri; 0 texturas, 0 luces. Determinismo: dos
   ejecuciones dan las mismas piezas.
9. El 駅名標 del maquinista tiene marco, cae en el parabrisas y nada lo tapa.

En el juego, `enforceStationKit` repite las mismas comprobaciones con el informe
real post-fusión: en desarrollo lanza, en producción registra. Informe en
`data-stationkit` (solo dev).

## Runtime

- LOD0 siempre a ≤ 300 u (lejos del anuncio de 260 u) y más lejos en pantallas
  grandes, por tamaño proyectado con histéresis (`stationKitLod0`); nada tras la
  niebla (`drawDistance`). Las dos mallas viven siempre en el grafo: solo cambia
  `visible`, que ningún hash lee; el calentamiento las enlaza al cargar.
- Noche y nieve son dos uniforms compartidos (`ART_KIT_UNIFORMS`).
- Bandera: `?stationkit=legacy` = ninguna carcasa, nada retirado (A/B y fusible).

## El mundo deja sitio a las carcasas (encaje, paquete A)

Lo construido antes del kit solo conocía la losa de 70 × 11. Ahora Game graba
las recetas **una vez, antes de plantar nada** (`recordStationKit` en
`src/game/stationShells.ts`; StationKit funde esos mismos registros) y las
reduce a unas pocas cajas por estación (`shellBoxes`: rejilla de 2 u, bandas de
altura de 3 u; 4–16 cajas, ~10 ms las 27). Los sustratos no cuentan: no salen
de la losa. Quien planta pregunta a `ShellClearance`:

- **Postes** (`poleLayout.ts`): ningún fuste a < 0,6 u de una caja, brazos
  libres, ningún vano por debajo de techo + 0,5. La línea de servicios se
  retira detrás de la estación (y sigue esquivando casas y árboles); un mástil
  de catenaria cruza la vía (hoy ninguno lo necesita: medido).
- **Dispersión** (Scenery, City): árbol, arbusto, casa, cartel o bloque que
  cae en una caja (+0,5 u) no se planta, **con todos sus dados tirados**
  (`PlantDraft`; `SakuraCanopyCloud.addTree(…, discard)` tira los de las
  tarjetas). La arboleda de Kiyomizu no se pierde: cada cerezo se aparta hacia
  fuera hasta que su copa queda libre.
- **Corredor** (`corridorLayout.ts`): el hueco de andén se alarga hasta donde
  la carcasa tocaría la valla/canaleta/cuneta, medido en el mundo (Karuizawa
  está en curva).
- **Landmarks** (`landmarkLayout.ts`): el torii de Fushimi Inari, a ≥ 20 u del
  borde exterior del andén (acta) y detrás del edificio.

Comprobación: `test/shellClearance.test.ts` (recetas reales, 30 estaciones,
cada regla con un fallo plantado) y, en dev, `data-shell-clearance`: la
auditoría de lo construido (`shellAudit.ts`) que lanza si algo quedó dentro.

## Hash

Cada familia que aterriza cambia, en el semántico, `station-landmarks` (la malla
del rótulo de sus estaciones pasa de `PlaneGeometry` a la fusión con el quad del
maquinista), los `platform-*` retirados en
sus estaciones (`roof`, `fascia`, `columns`, `column-bands`, `struts`,
`lamp-housings`, `sign-frames`, `sign-rods`, `benches`, `clock-poles`,
`clock-faces`, `map-boards`, `beams` y `windbreaks` o `ridges`/`lantern-posts`),
los conservados cuyas fijaciones mueva (Tokyo: `platform-led-strips`) y añade
`stationkit-<familia>`. El sustrato (WP-K7) ya movió los 16 retirados en
Susukino/Nishiki/Nara, `platform-lamp-bodies` y `platform-lanterns` (Nishiki,
Nara), `platform-led-strips` (Susukino) y añadió `stationkit-substrate`.
`?boarding=off` solo cambia `stationkit-*`. Con `?stationkit=legacy` el mundo es
el de 0.2.3 (8/8).
