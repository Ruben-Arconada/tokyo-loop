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
| `src/game/stationKitRecipe.ts` | API de receta, fijaciones conservadas, sustrato, semillas (puro) |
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
8. LOD0 ≤ 2 draws y ≤ 2.800 tri; LOD1 1 draw, sin vidrio, ≤ 200 tri; 0 texturas,
   0 luces. Determinismo: dos ejecuciones dan las mismas piezas.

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

## Hash

Cada familia que aterriza cambia, en el semántico, los `platform-*` retirados en
sus estaciones (`roof`, `fascia`, `columns`, `column-bands`, `struts`,
`lamp-housings`, `sign-frames`, `sign-rods`, `benches`, `clock-poles`,
`clock-faces`, `map-boards`, `beams` y `windbreaks` o `ridges`/`lantern-posts`),
los conservados cuyas fijaciones mueva (Tokyo: `platform-led-strips`) y añade
`stationkit-<familia>`. Sin ninguna familia el mundo es idéntico (8/8).
