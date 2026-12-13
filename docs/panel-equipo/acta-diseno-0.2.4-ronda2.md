# Acta de la segunda reunión de diseño — 0.2.4 (2026-12-01)

La primera candidata (`6679b89`) pasó la prueba a ciegas del acta con 91 de 91 comparaciones a favor y una **mediana de magnitud de 18 (×1,8)**, lejos del objetivo de 40. Esta reunión responde a una sola pregunta: **qué tanda de trabajo acerca más ese ×1,8 al ×4 dentro de la holgura de presupuesto**. Siete propuestas, un acta candidata redactada por producción y una votación paquete a paquete.

**Resultado de la votación: los cinco paquetes entran, 7 de 7, sin ningún veto** (34 votos «a favor con condición» y 1 «a favor»). Las condiciones de cada perfil están al pie de cada paquete y son parte del encargo. Los vetos anteriores VEG-2 (relleno vegetal sin medir) y SUE-3/C13 (parcelas y líneas en el suelo) se levantan **solo** con las condiciones escritas aquí.

Los datos completos (propuestas, acta y votos) están en `acta-diseno-0.2.4-ronda2.json`.

## Diagnóstico y libro de cuentas

ACTA CANDIDATA, segunda reunión de diseño, redactada por Sam Okafor (producción). Diagnóstico común de los siete perfiles, comprobado contra las capturas, la CLAVE de la sesión 2, City.ts, Scenery.ts y la tabla de coste.

(1) El ×1,8 no se explica por un defecto. Casi todo lo grave que anotaron los jueces está en la imagen de 0.2.3: el cubo que flota en par-02-x, las losas inclinadas en par-05-y, la marquesina negra en par-08-x y las torres sin ventanas en 06-x, 11-y, 12-x y 13-x. La 0.2.4 ya cobró la pulcritud, y por eso gana 91 de 91.

(2) Lo que falta es contenido entre la vía y el horizonte. City.buildBuildings planta una caja cada 55/densidad u, en lados alternos, a 34–104 u de la vía y con `rotation.y = rngCity()*π`. Entre la valla del corredor y la primera torre solo hay suelo liso, y eso es lo que los jueces llaman «llanura vacía», «torres de cartón» y «maqueta». La silueta de fukuoka-cab-day (14) es idéntica en base-arnes y en after.

(3) En Dōtonbori de noche no se ve ningún rótulo. Los 6 pools de neón (Scenery.buildNeonSigns) solo plantan entre −53 y +124 u del marcador, y desde 300 u quedan fuera de cuadro.

(4) Los jueces anotan pocos defectos de la candidata, y menores: la cuña naranja y la doble cubierta del andén de Tokio (08-y), el suelo nocturno de Nagoya demasiado claro (09-y, la misma razón por la que «noche intacta» suspende con +13 %), el verde lima de Nara (11-x), el suelo lejano borroso en la CCTV y las copas de cerezo o el pino que se leen como recortes.

(5) La cabina tiene un techo estructural. En once de las trece poses, la mitad del cuadro es la cabina, idéntica antes y después, y está vetada (CAB-03/04/05, FOV 68). Estimación honesta con los cinco paquetes: la mediana pasa de 18 a 24–28 (×2,4–2,8). No llega a 40. Pasar de ahí exige tocar la cabina o el encuadre, y eso se eleva a Rubén.

HOLGURA REAL, más estricta que el tope global. Mediodía: +6 draws en fukuoka-platform (156/162) y +8 en kamakura y enoshima-platform. Noche (tope: diferencia ≤ 0 contra la base): **+2 en fukuoka-platform-2200 (144/146)**. Triángulos: la peor pose, tokyo-cab-2200, deja ≈ 116k. Sombra: 19 draws y 64,6k tri como máximo.

Hay una consecuencia que cambia la forma de lo propuesto. Aiko, Marco y Diego querían meter el tejido en los pools `city-buildings-*`. Esos pools tienen `castShadow = true` y se dibujan ENTEROS en el pase de sombra: 2.500 cajas × 12 tri son +30k tri de sombra, por encima de 70k. Por eso el tejido va en pools propios que no proyectan (la variante de Yui), y paga draws.

LIBRO DE CUENTAS CONJUNTO (tope duro por pose):
- Draws brutos: +7 como máximo (D2-2 +3, D2-3 +2, D2-5 +2).
- Financiación: D2-3 fusiona los 6 pools de neón en una sola malla, que ahorra −5 en las 66 poses. Neto: ≤ +2 en la peor pose y ≤ 0 en fukuoka-platform-2200.
- Triángulos en vista: ≤ +74k (40k + 22k + 10k + 2k) de los 110k.
- Texturas: ≤ +1,5 MiB.
- Programas: 0. El único +1 permitido queda en reserva de producción y no se asigna.
- Pase de sombra: 0 draws y 0 tri nuevos (lo nuevo no proyecta; el proxy de neón no cambia).
- ms de GPU en cabina a mediodía: ya suspende (×1,17). Ningún paquete puede empeorarlo más de lo que fija su tope, y el veredicto lo dan las dos sondas del iPhone, que aún no han corrido.

FICHEROS COMPARTIDOS, para que los cinco worktrees no se pisen. Antes de abrir los worktrees, producción hace un COMMIT 0 que deja preparado:
- en `gfxFlags.ts` (interfaz, GFX_DEFAULTS, parseGfxFlags y test), todos los fusibles nombrados abajo, inertes hasta que su paquete los lea;
- el hueco `OPAQUE_ORDER.fabric`;
- en `Rng.ts`, los nombres de `WorldStream` 'city-fabric', 'groves' y 'ridge';
- `src/game/cityFabricTypes.ts`, con el tipo `FabricLot` y la firma de `getFabricLots()`.

`worldReferences.ts` lo re-captura SOLO el integrador, tras cada merge y en este orden: D2-1 → D2-3 → D2-2 → D2-4 → D2-5. Ningún worktree edita `warmup.ts`: si `__table()` muestra un programa nuevo, el paquete no entra.

## D2-1 · Fachada que habla: rótulos 看板 en arista y cara en sombra legible, dentro del shader de fachada (0 draws)

*Propuesto por: Marco Ferretti, Yui Sakamoto, Aiko Tanabe, Diego Reyes.*

### Qué se ve

Columnas verticales de rótulo tategaki (1,2–2 u de ancho) montadas en una ARISTA del edificio, de modo que se leen desde dos caras. Van de la 2.ª planta a un tercio de la altura y se suman a una banda horizontal sobre el zócalo comercial. Fondo saturado por distrito y bloques claros que a distancia se leen como letras sin serlo: ningún carácter real, ninguna marca, ningún símbolo.

Reparto por distrito:
- youth y downtown: pared de rótulos;
- urban: algunos;
- business: escasos, blancos y fríos;
- green, bay y quiet: ninguno.

De noche, la banda sustituye a las ventanas que tapa con la misma energía media. Dōtonbori pasa a tener neón a la vista y Nagoya sigue fría.

Cara a contraluz: conserva vanos y un piso de valor; deja de bajar a negro.

Es gratis en las torres actuales y rinde el doble encima del tejido de D2-2, a 30–100 u. Poses: dotonbori-cab-night, nagoya-cab-night, tokyo-cab-day-4x3, susukino-cab-day, nagoya-cab-day, fukuoka-cab-day-4x3 y tokyo-platform-cctv, en color y en B/N.

### Cómo se construye

Ficheros propios (exclusivos):
- `src/game/facadeShader.ts`;
- `src/game/facadeLayout.ts` (o el fichero donde viva `FACADE_PALETTES`);
- `test/facadeKanban.test.ts` (nuevo).

No toca City.ts ni ningún dato del mundo.

(1) Rótulos. Una capa más del MISMO programa de fachada.
- El hash entero por instancia que ya sale de `instanceMatrix` (válido bajo sectorize) decide: si el edificio lleva rótulo, en qué arista (0–3), su color y su densidad.
- `FACADE_PALETTES` gana `kanbanShare`: youth 0,35, downtown 0,25, urban 0,15, business 0,08, shitamachi 0,1 (solo en bajos), green, bay y quiet 0. También gana una paleta de 3–4 colores en uniform (`uFacKanban`).
- La banda se mide en crujías y plantas (FLOOR_H = 3,4), como las ventanas, para no leerse como pegatina. Se filtra con el MISMO filtro de caja analítico (`facadePulse`/`facadeStep`, FILTER_PX): por debajo del píxel se funde en su color medio.
- Pseudo-glifos: un patrón de rectángulos que sale del hash, con cero lecturas de textura.
- Un atlas de glifos genéricos (R8 512²) SOLO entra si Haruto firma la lista: sin marcas, sin símbolos religiosos, revisión nativa como el precedente 戸締.
- Noche: `emit` de la banda × `lampFactor`/`uWindowDusk`, normalizado para que la radiancia media de la cara sea la de las ventanas tapadas (`windowRadiance`).
- La variante BAKED de landmarks recibe lo mismo vía `bakeFacadeAttributes`.

(2) Relleno de cara en sombra (P3b de Aiko). Un piso de iluminación indirecta en las caras con NdotL ≤ 0, desde el hemisferio que ya llega, más un contraste mínimo vano/muro independiente de NdotL. Sin tocar tone mapper ni exposición.

Fusibles (ya creados en el commit 0, leídos aquí):
- `?kanban=off` y `?facadefill=legacy`;
- los dos van por UNIFORM, nunca por `#define`, para no crear variante de programa.

Hash: ninguno (no cambian matrices, colores, cuentas ni dados).

### Presupuesto (topes duros)

- Draws: 0 de día y de noche, en todas las poses.
- Triángulos: 0.
- Pase de sombra: 0 draws y 0 tri.
- Texturas: 0. Tope de 1 MiB solo si entra el atlas firmado.
- Programas: 0. La cuenta de `__table()` es idéntica a la de la RC en el barrido mediodía → túnel → crepúsculo → noche → invierno; la clave de caché del material no cambia.
- GPU: ms de cabina a mediodía en escritorio ≤ +2 % sobre la RC, intercalado ×3.
- Energía nocturna: luma media del parabrisas ±3 % sobre la RC en dotonbori-cab-night y nagoya-cab-night. Nagoya no puede subir: la puerta «noche intacta» ya suspende con +13 %.

### Puertas

- `__worldHash()` y `__semanticHash()` idénticos a la RC con `?canon` (dos cargas limpias); `__checkWorld` 8/8 sin cambios
- `__table()` en las 66 poses: draws, tri, sombra y programas idénticos a docs/rc/rc-0.2.4/cost-table.json
- Capturas antes/después con `?kanban=off` frente al defecto en las 7 poses citadas y en la hoja de 30 estaciones de noche; además, CCTV en B/N (cctv-02/07/08/10/11)
- `__frameDiff` a 80 km/h en Nagoya, Dōtonbori y Tokio ≤ el de la RC (referencia 2,6/255 en Nagoya), y vídeo de 10 s por cámara aprobado por Yui: cero moiré o centelleo en el 60 % central
- Luma nocturna ±3 % y distinción a ciegas de las dos noches (los 7 jueces, ≥ 5 de 7) antes del merge
- El fotograma de arranque, con `?facadefill`, conserva el «lado del sol» que leen los 6 de 7 de la sesión 5: si baja, `facadefill` se queda en legacy y el rótulo entra solo
- Revisión de Haruto: ningún patrón se lee como kanji mal formado ni como marca; `data-art021` sin cambios

### Vetos que toca

Ninguno formal.

- EST-5 vetó los tonos por instancia en la LOSA del andén, no en la fachada: queda confirmado en esta acta.
- Salvaguardas:
  - «noche intacta ±10 %», con energía neutra y medida;
  - «distinguir las dos noches»: business blanco, frío y escaso;
  - acabado de Yui, con el mismo filtro que ya pasó su puerta;
  - «sin marcas reales ni símbolos religiosos»: pseudo-glifos por defecto y atlas solo con firma nativa. Los rótulos viven en edificios, que ya están fuera de las carcasas y a más de 20 u de cualquier andén.
- El relleno de sombra no toca el tone mapper (vetado) ni la exposición nocturna certificada.

### Dependencias

Ninguna para construirse. Commit 0: fusibles `kanban` y `facadefill`. Es el primero en el orden de merge. Rinde el doble cuando D2-2 entra, pero no lo necesita.

### Votos y condiciones

- **Aiko Tanabe** — a favor con condición: Además de la luma ±3 %, el rótulo se tiene que VER: en la captura por defecto de dotonbori-cab-night hay al menos 3 columnas 看板 distinguibles en el 60 % central del parabrisas. Con `?kanban=off` hay 0. Si no se cumple, se suben densidad o ancho dentro de youth, nunca la energía. El relleno `facadefill` tiene que dejar en la cara a contraluz un contraste vano/muro de al menos 1,3:1 en luma, medido en nagoya-cab-day y susukino-cab-day. Su puerta del «lado del sol» se mide con la misma captura de arranque de la sesión 2. Si baja, `facadefill` se queda en legacy, como ya dice el acta.
- **Marco Ferretti** — a favor con condición: Rótulos y relleno en el MISMO programa de fachada: `__table()` muestra la misma cuenta de programas y la misma `customProgramCacheKey` que la RC en el barrido mediodía→túnel→crepúsculo→noche→invierno. `kanban` y `facadefill` van por uniform. La rama del pseudo-glifo se calcula solo dentro de la máscara de la banda: nada de patrón evaluado en toda la cara. Coste de GPU en cabina a mediodía ≤ +2 % sobre la RC, medido intercalado ×3 con `?kanban=off&facadefill=legacy` frente al defecto. Si lo supera, `facadefill` vuelve a legacy y se repite la medida. Si un atlas de glifos llega a entrar, ≤ 1 MiB y con mipmaps, y cuenta en el libro de texturas.
- **Yui Sakamoto** — a favor con condición: Jerarquía y acabado medibles, además de las puertas del paquete. (a) De día, ningún rótulo kanban supera en croma ni en contraste de luma contra su fachada al 駅名標 ni a la línea de borde de andén de la estación más cercana visible. Se comprueba muestreando píxeles en tokyo-cab-day-4x3, susukino-cab-day y tokyo-platform-cctv, y la señalética de estación sigue siendo el elemento gráfico más saliente. (b) Croma de la paleta uFacKanban con tope HSV S ≤ 0,75 de día. De noche, ningún píxel de banda satura (≥ 250 en los tres canales) en mayor proporción que las ventanas a las que sustituye. (c) Los bloques de pseudo-glifo ocupan ≥ 2 px a 1x DPR a 30 u o se funden en su color medio por el filtro de caja: nada de grano entre 1 y 2 px. (d) facadefill: la razón de luma entre cara al sol y cara en sombra de la misma torre se queda ≥ 1,3 en el fotograma de arranque y en fukuoka-cab-day-4x3. Si baja de ahí, facadefill queda en legacy y el rótulo entra solo.
- **Diego Reyes** — a favor con condición: Los rótulos de fachada son ESTÁTICOS: sin parpadeo, barrido ni ciclo de color en el shader (un neón que late en silencio contradice el ambiente sonoro, y la ciudad sigue sin audio por zonas). Su encendido nocturno sigue exactamente a lampFactor/uWindowDusk, la misma curva que las ventanas, sin un umbral propio. Puerta: clip de 10 s con muted:false a la entrada de Dōtonbori de noche, en el que el anuncio a 260 u suena con los rótulos ya a la vista desde ~300 u, y p95 de f:audio y suma de a:* ≤ RC + 10 % en la sonda.
- **Haruto Endo** — a favor con condición: (a) Antes del merge, revisión mía sobre hoja de contacto de las 7 poses y la hoja nocturna de 30 estaciones, a 1x y recortes a 2x: ningún bloque de pseudo-glifo puede formar un cluster de trazos que se lea como kanji o kana mal formado (regla operativa: cada 'carácter' es un rectángulo macizo o como mucho dos barras paralelas; nada de cruces, ganchos ni diagonales). Si uno solo falla, ese patrón sale del hash. (b) Tategaki real: una columna por rótulo con proporción alto/ancho ≥ 4:1, y como máximo un rótulo por arista; la 'pared de rótulos' de youth/downtown es en la banda horizontal sobre el zócalo, no columnas apiladas en las cuatro aristas. (c) Paleta sin el par rojo bermellón + blanco ni rojo + dorado como combinación dominante en un mismo rótulo (se lee como santuario/omamori); verificable en `uFacKanban`. (d) El atlas de glifos sigue fuera salvo lista firmada por revisor nativo, igual que 戸締/戸閉. (e) shitamachi 0,1 solo en bajos, como dice el acta, comprobado en el test `facadeKanban.test.ts`.
- **Lena Vogt** — a favor con condición: (a) La paleta de rótulos (uFacKanban) excluye los tonos de aspecto de señal: ningún color de banda a menos de ΔE2000 15 del rojo, verde y amarillo de las señales y testigos de cabina, comprobado en test/facadeKanban.test.ts; así respetamos el veto de «nada de señales encendidas» y no se crea confusión para daltónicos. (b) Ningún parpadeo ni animación de rótulo: la emisión es estática por diseño (seguridad fotosensible). (c) La legibilidad de lo diegético funcional no puede bajar. El contraste de luminancia del cartel de velocidad (el «250» de dotonbori-cab-night), del 駅名標 y del rótulo NEXT contra su fondo inmediato, con el fusible kanban activado, debe ser ≥ el que tiene con ?kanban=off, medido por rectángulo con gl.readPixels en las 7 poses. (d) La revisión de moiré se hace también con ?quality=low (DPR 1,5, sin MSAA) en capturas de 667×375 y no solo en escritorio.
- **Sam Okafor** — a favor con condición: Antes del merge, el integrador adjunta: (a) `__table()` en el barrido mediodía→túnel→crepúsculo→noche→invierno con la cuenta de programas IDÉNTICA a la RC (138 en fukuoka-platform), con `kanban` y `facadefill` como uniform y no como `#define`; (b) ms de GPU en cabina a mediodía ≤ +2 % sobre la RC, intercalado ×3 con `?kanban=off`; (c) luma nocturna ±3 % en Dōtonbori y Nagoya. Si entra el atlas de glifos, va en un commit separado, con la firma de Haruto en el acta, y puede revertirse sin tocar el resto.

## D2-2 · Tejido urbano: manzanas bajas alineadas con la vía en pools propios sin sombra, y torres en retícula

*Propuesto por: Aiko Tanabe, Marco Ferretti, Yui Sakamoto, Diego Reyes.*

### Qué se ve

En los tramos urban y mid, entre la valla del corredor y las torres, aparecen frentes de calle: manzanas de 2 a 8 plantas.
- El frente va alineado con la tangente de la vía.
- Huecos de 6–10 u entre grupos de lotes se leen como calles transversales sin dibujar nada en el suelo.
- Detrás hay una segunda fila más alta.

Las torres existentes dejan de estar giradas al azar: quedan a ±8° de la tangente y se leen como manzana, no como naipes.

De noche, miles de bajos comerciales encendidos con la regla de 0.2.3: la llanura negra pasa a ser calle.

Poses: tokyo-cab-day-4x3, fukuoka-cab-day-4x3, nagoya-cab-day, nagoya-cab-night, dotonbori-cab-night, kamakura-cab-day-4x3 (lado de tierra), enoshima-exterior-day (lado de tierra) y tokyo-platform-cctv (el llano izquierdo). No toca Susukino, Nishiki ni Nara.

### Cómo se construye

Ficheros propios:
- nuevos `src/game/cityFabricLayout.ts` (puro y testeable en node), `src/game/cityFabric.ts` (construcción), `src/game/fabricContract.ts` y `test/cityFabric.test.ts`;
- la implementación de `src/game/cityFabricTypes.ts` (firma creada en el commit 0);
- en `src/game/City.ts`: la llamada tras `buildBuildings()`, la exposición de `themeGroups` y de un registro de AABB de torres, y UNA línea de `buildBuildings`.

Commit 1 · Retícula de torres. En `buildBuildings` se sustituye `dummy.rotation.y = this.rngCity() * Math.PI` por `tangentYaw + (this.rngCity() - 0.5) * 0.28`.
- Es el MISMO dado: `rngCity` no se desplaza.
- Se conservan las comprobaciones por semidiagonal.
- `?towergrid=legacy` devuelve el giro libre.
- Hash: cambian matrices de `city-buildings-*` y nada más. Va en su propio commit con re-captura.

Commit 2 · Tejido.
- Disposición: `fabricLots({track, shells, road}, rand)` con `rand = worldStream('city-fabric')`, memoizado en `getFabricLots()` por (semilla, track). Así D2-5 lo lee sin volver a pedir el flujo, que el guard de Rng.ts rechazaría.
- Lotes en el marco de la vía (t, offset):
  - frente 14–24 u y fondo 12–24 u;
  - calles: un hueco de 6–10 u cada 2–5 lotes;
  - fila 1 desde el borde de `corridorLayout` (≥ 14 u) hasta 45 u; fila 2 de 55 a 110 u;
  - plantas en múltiplos de `FLOOR_H`: urban 3–8, mid 2–4; quiet no recibe tejido;
  - giro: tangente ± 0,05 rad;
  - el lote crece con la distancia para que no haya cajas de menos de un píxel.
- Apoyo: `groundHeightAt(point.y, side*offset)` cerca y `terrainRelief` lejos, con la base hundida 0,5 u. La fachada que mira a la vía (regla 3 de AGENTS: frente en `side*width/2`) se valida desde la cámara real.
- Exclusiones, todas por semidiagonal:
  - `shells.propBlocked`, `insidePlatformKeepOut` con `PLATFORM_GEOM`;
  - `mountainRoadPath`/`blocksRoad`, `trenchDepthAt > 0,25` y `TRENCH_APPROACH`;
  - `CROSSING_GAP_HALF` más la aproximación al paso a nivel;
  - el registro de AABB de torres;
  - la ventana del neón de estación (−60…+130 u del marcador, 10–40 u);
  - en mid, todo lo que quede por debajo de 60 u (las filas de casas de Scenery, que este paquete no lee);
  - las estaciones `ART021_STATIONS` y `ART023_STATIONS` enteras (art021 y art023 no se mueven) y el lado mar de bay.
- Sincronía con el sonido (Diego): ningún lote corta el segmento de visión desde 300 u antes del marcador hasta el andén, comprobado en las curvas.
- Mallas:
  - una `InstancedMesh` por zona de estación (de punto medio a punto medio entre marcadores), con esfera envolvente local para que muerda el frustum;
  - geometría de caja SIN cara inferior (10 tri);
  - material = el MISMO objeto `themeGroups.get(distrito).material` (0 programas);
  - `castShadow = false` y `receiveShadow = true`;
  - `OPAQUE_ORDER.fabric`, antes del terreno, puesto con `claimDrawOrder()`;
  - `tagGroup('city-fabric-<distrito>')`.
- Fusible: `?fabric=off` no construye nada; al ser flujo propio, nada más se mueve.
- Contrato (`fabricContract.ts`, como `vegContract.ts`): `assertFabricBudget` con cota de diseño «en vista», invocado por el builder (regla 8: lanza en dev y registra en producción).

### Presupuesto (topes duros)

- Draws:
  - ≤ +3 en vista a mediodía y ≤ +2 de noche, en cualquier pose;
  - en fukuoka-platform-2200, ≤ +1 hasta que entre el ahorro de neón de D2-3;
  - en las platform de Fukuoka, Kamakura y Enoshima a mediodía, ≤ +3.
- Triángulos: ≤ 40k en vista y ≤ 60k en el anillo (≤ 6.000 lotes × 10 tri).
- Pase de sombra: 0 draws y 0 tri. El commit 1 solo mueve matrices de emisores que ya existían; la cuenta no cambia.
- Texturas: 0.
- Programas: 0.
- Memoria de matrices: ≤ 0,5 MB.
- GPU: ms de cabina a mediodía en escritorio ≤ +5 % sobre la RC (≤ +6 % junto con D2-1).

### Puertas

- `test/cityFabric.test.ts` en `npm test`: 0 intrusiones (carcasas, andén, corredor, carretera, trinchera, pasos a nivel, AABB de torres), 0 lotes en las estaciones art021/art023, línea de visión libre en las 30 estaciones, mismos dados de `rngCity` antes y después del commit 1
- `__semanticDiff`: commit 1 solo `city-buildings-*`; commit 2 solo `city-fabric-*` nuevos; re-captura del integrador con dos cargas limpias de `?canon&checkWorld`
- `__table()` en las 66 poses dentro de los topes por pose; `shadowDraws` y `shadowTriangles` idénticos a la RC
- Capturas de las 8 poses y de las hojas de 30 estaciones (día, noche y exterior), con `?fabric=off` frente al defecto
- Vídeo de 10 s (Yui) en fukuoka-cab-day, tokyo-platform-cctv y dotonbori-cab-night, también en `?quality=low`: nada flotando, sin pop ni centelleo de siluetas en el 60 % central
- Filas de sincronía de Diego (P1): la estación se ve cuando suena el anuncio a 260 u, la barrera durante la campana y el portal del túnel
- Se mide, sin prometerlo, el valor «≥ 55 % del parabrisas con luma ≥ 110» en Tokio (50,9 %) y Nagoya (54,5 %)

### Vetos que toca

- EDI-04 queda matizado: el commit 1 mueve las matrices de 6 grupos, pero no cambia la geometría ni carga la sombra. Va en un commit aparte con su semanticDiff.
- No es VEG-2: no es vegetación, se mide en las 66 poses y no tiene excepciones de ocupación.
- SUE-3/C13 sigue en pie: la calle es el hueco entre manzanas, no pintura en el suelo.
- Las filas de sincronía de Diego (P1) se conservan con la prueba de línea de visión.
- `art021`, `art023` y `cab0212` siguen verdes: esas estaciones quedan excluidas.

### Dependencias

- Commit 0: fusibles `fabric` y `towergrid`, flujo 'city-fabric', `OPAQUE_ORDER.fabric` y la firma de `cityFabricTypes.ts`.
- Merge después de D2-3, que trae el ahorro de −5 draws para la noche de Fukuoka.
- D2-5 consume `getFabricLots()`.

### Votos y condiciones

- **Aiko Tanabe** — a favor con condición: Es el paquete que ataca la causa del ×1,8, la llanura vacía entre la valla y las torres, así que su puerta tiene que medir eso. En las capturas por defecto de tokyo-cab-day-4x3, fukuoka-cab-day-4x3 y tokyo-platform-cctv, el suelo liso visible entre la valla del corredor y la primera torre baja al menos un 50 % respecto a `?fabric=off`. Se mide con una máscara de píxeles de suelo sobre la misma franja de pantalla. Además, la silueta de la fila 1 no puede ser una regla: en cada tramo de 10 lotes hay al menos 3 alturas distintas en plantas. Y el giro de la retícula (`towergrid`) se valida desde la cabina real: las caras frontales se ven a ±8° de la tangente, no de canto. Si D2-2 no pasa el umbral de ocupación de pantalla, D2-5 no entra.
- **Marco Ferretti** — a favor con condición: (a) Merge solo después de que D2-3 tenga el −5 de neón confirmado en las 66 poses. (b) `shadowDraws` y `shadowTriangles` idénticos a la RC en las 66 poses, tanto tras el commit 1 (towergrid) como tras el commit 2. (c) Draws en vista medidos con `__table()` en las 66 poses, no estimados: ≤ +3 a mediodía y ≤ +2 de noche. Hay que demostrar que la esfera envolvente local de cada pool por zona deja fuera de cuadro las zonas vecinas. Si una pose se pasa, se fusionan zonas antes de tocar el tope. (d) Programas: el pool usa el mismo objeto material de `themeGroups` y la cuenta de `__table()` no cambia. (e) GPU de cabina a mediodía ≤ +5 % solo, y ≤ +6 % acumulado con D2-1, intercalado ×3 con `?fabric=off`. (f) `assertFabricBudget` invocado por el builder, con test en `npm test` que ejerce esa misma función. (g) `?fabric=off` entra en la escalera de fusibles del acta C2, como primer peldaño antes de `sky=lite`, para cuando corran las sondas del iPhone.
- **Yui Sakamoto** — a favor con condición: (a) Ritmo: el tejido no puede leerse como un patrón periódico. En la hoja de 30 estaciones de día, ninguna secuencia de ≥ 6 lotes consecutivos repite el mismo par (frente, plantas). Lo verifica test/cityFabric.test.ts sobre getFabricLots(). (b) Valor por planos: la fila 1 (≤ 45 u) tiene en mediodía una luma media de fachada a la vía distinta de la fila 2 y de las torres en ≥ 8/255, para que haya tres planos y no un muro. Se mide en tokyo-cab-day-4x3 y fukuoka-cab-day-4x3. (c) Noche: la luma media del parabrisas de nagoya-cab-night con D2-1 + D2-2 + D2-4 integrados queda ≤ +10 % sobre 0.2.3. Si no, los bajos comerciales de business se apagan por uniform hasta cumplir, sin bajar la luz de Dōtonbori más de un 3 %. (d) La silueta de la estación (cubierta y 駅名標) no queda tapada por el tejido en el fotograma de 260 u del anuncio en las 30 estaciones, como cierre visual de la prueba de línea de visión de Diego.
- **Diego Reyes** — a favor con condición: La prueba de línea de visión de test/cityFabric.test.ts cubre, además de las 30 estaciones (desde 300 u hasta el andén), dos objetivos más. (a) Cada paso a nivel: la barrera y las luces se ven desde 260 u antes y mientras crossingBellActive, tanto con lotes como con las torres re-orientadas por towergrid. (b) Cada portal de túnel: se ve desde 150 u antes de la entrada, para que el cambio de reverberación coincida con lo que se ve. Un lote o una torre que tape cualquiera de ellos hace fallar el test. Las filas P1 de sincronía (portal de entrada y salida, paso a nivel, parada, zonas) se graban con muted:false en tokyo-cab-day, nagoya-cab-night y dotonbori-cab-night. Las notas de versión dicen explícitamente que la calle llena sigue muda (deuda de audio por zonas).
- **Haruto Endo** — a favor con condición: (a) Línea de visión ferroviaria, no solo la del anuncio: `test/cityFabric.test.ts` añade que ningún lote corta el segmento ojo del maquinista → cada poste kilométrico/de distancia (los carteles 250 y similares), cada 踏切 y el borde del andén, desde al menos 300 u antes, comprobado en curvas a ambos lados. (b) Los huecos de calle transversal no pueden caer enfrente de un tramo sin paso a nivel cuya calle parezca cruzar la vía: las calles transversales del tejido terminan en la valla del corredor (calle en fondo de saco), y el único cruce legible es un 踏切 existente; se comprueba en las 8 capturas. (c) La retícula de torres a ±8° mantiene las comprobaciones de semidiagonal contra el gálibo/corredor y el test demuestra 0 intrusiones tras el commit 1, no solo mismos dados. (d) Sin tejido en tier quiet ni en los entornos de Kioto con caserío bajo (Kiyomizu, Fushimi) por encima de 4 plantas en fila 1: la altura en fila 1 de downtown histórico queda en 2–4 plantas, verificable por estación en el layout.
- **Lena Vogt** — a favor con condición: (a) Prueba a tamaño real, la mía del acta (§2.5): móvil en apaisado a 667×375 con el HUD encendido, 3 s por imagen. Con ?fabric=off frente al defecto, la estación de destino y la vía se siguen localizando a la primera en ≥ 6 de 7, porque el tejido no puede convertir el plano medio en ruido detrás de los controles. (b) El vídeo de Yui también en quality=low y a DPR 1,5: cero pop de lotes en el 60 % central. (c) El fusible fabric queda activado por defecto en main solo después de que las dos sondas del iPhone hayan corrido sobre la tanda. Si alguna suspende por su culpa, el defecto pasa a off sin revertir el código.
- **Sam Okafor** — a favor con condición: (1) El commit 1 (retícula de torres) va solo, con `__semanticDiff` limitado a `city-buildings-*` y `shadowDraws`/`shadowTriangles` iguales a la RC en las 66 poses. Las torres sí proyectan sombra: girarlas cambia lo que tapan, aunque no la cuenta. (2) El commit 2 no se integra hasta que el −5 de D2-3 esté medido en las 66 poses de la tabla. En fukuoka-platform-2200 el neto queda ≤ 0 frente a la base (146), y cada pose queda dentro de su tope de libro. (3) Se añade a docs/SISTEMAS-0.2.4.md que `fabric=off` (y `streets=off`) es el PRIMER peldaño de la escalera C2 si falla una sonda del iPhone, por delante de `sky=lite`. Es geometría nueva sin medir en un teléfono, y no puede quedar sin freno.

## D2-3 · Plano medio verde, cordillera continua y el neón en una sola malla (financia la noche)

*Propuesto por: Yui Sakamoto, Aiko Tanabe, Diego Reyes.*

### Qué se ve

En los tramos green y quiet, la pradera vacía se rompe en bosquetes 雑木林 de 10–40 copas y en 屋敷林 junto a los caseríos. Son masas que nacen del suelo, con el vientre en sombra propia. Así ganan plano medio, y la superficie para el rojo del arce y la nieve, que ya existen.

En el horizonte, una cordillera de tres capas de perspectiva aérea sustituye a los ≤ 24 conos de `horizon-peaks`.

En la cámara de andén, las copas de cerezo dejan de leerse como discos (cctv-05/06) y el pino deja de estar «pegado al poste» (cctv-11).

El neón no cambia a la vista, pero pasa de 6 draws a 1.

Poses: nara-cab-day, takayama-cab-day-4x3, kamakura-cab-day-4x3, kiyomizu-exterior-dusk y enoshima-exterior-day. La cordillera se ve en casi todas las de cabina.

### Cómo se construye

Ficheros propios (exclusivos):
- `src/game/Scenery.ts`: `buildNeonSigns`, `buildDistantRanges` y `buildVegetation`;
- nuevos `src/game/groveLayout.ts` (puro), `src/game/groveContract.ts` y `test/groveLayout.test.ts`.

(1) PRIMER COMMIT · Neón en una malla.
- Los 6 `InstancedMesh` por diseño (`neon-signs-${i}`, que abarcan el anillo y son 6 draws en cada pose) pasan a una sola `Mesh` no instanciada.
- La geometría fusionada sale de las MISMAS matrices, con las UV en un atlas de 6 celdas. El atlas se compone en Scenery dibujando los 6 canvas que ya devuelve `makeNeonSignTexture`; `signage.ts` no se toca.
- El material tiene los mismos parámetros (map, emissiveMap, emissive) y entra en `this.neonMats`: es el mismo programa.
- `rngSignage` se consume EXACTAMENTE igual, y `neon-sign-shadow` y `neon-sign-poles` no cambian.
- Fusible `?neonatlas=off`.
- Hash: `neon-signs-0..5` pasa a ser `neon-signs` (declarado).

(2) Bosquetes.
- Disposición en `groveLayout.ts`, con `worldStream('groves')`.
- Geometría: icosaedro deformado de unos 20 tri con la base aplanada (el vientre se oscurece con la propia luz, sin colores de vértice).
- Material: el MISMO objeto de material que `pine-foliage` (o `scrub`; se confirma con `__table()`), con `instanceColor` y `registerPool` para el repintado de estación.
- Mallas: una `InstancedMesh` por tramo con esfera local, `castShadow = false`, sin `alphaTest` y sin textura.
- Solo en tiers quiet y green. Así no compite con el tejido de D2-2, que es urban/mid, y no depende de él.
- Exclusiones: `shells.propBlocked`, el corredor, ≥ 20 u de cualquier andén (`PLATFORM_GEOM`), la carretera y la trinchera.
- Además, un cono de visión de 300 u hacia la estación de Nara, sus landmarks y su viñeta, más la franja autoral de 54 u.
- Apoyo: `groundHeightAt`/`terrainRelief`, con la base hundida.
- Fusible `?groves=off` y contrato `groveContract.ts`.

(3) Cordillera.
- Se queda en el MISMO pool `horizon-peaks`: mismo material, mismo `registerPool('mountain')`, 1 draw.
- Cambian la geometría (un lomo alargado en vez de un cono) y el número de instancias (unas 120 en tres capas, aclaradas hacia la niebla por `instanceColor`).
- `rngTerrain` conserva sus llamadas en el mismo número y orden. Lo extra sale de `worldStream('ridge')`.
- Se conservan los arcos de bahía (0,70–0,95) y de colina (0,19–0,31) y Fuji.
- Fusible `?ridge=legacy`.

(4) Copas.
- Primero se diagnostica por coordenadas (cctv-05/06/11).
- Si la copa no apoya en el tronco, o el tronco no apoya en `groundHeightAt`, se corrige la cota.
- Si es solo de lectura, se aplana la cara inferior de la copa en la geometría.
- Ningún sorteo nuevo.
- Fusible `?crowns=legacy`.

### Presupuesto (topes duros)

- Draws:
  - neón −5 en las 66 poses, de día y de noche;
  - bosquetes ≤ +2 en vista, y 0 en las poses urban y bay;
  - cordillera 0 neto;
  - neto del paquete ≤ −3 en cualquier pose.
- Triángulos: ≤ +22k en vista (bosquetes ≤ 18k, cordillera ≤ +4k netos) y bosquetes ≤ 80k en el anillo.
- Pase de sombra: 0 draws y 0 tri. Bosquetes y cordillera con `castShadow = false`; el proxy de neón queda intacto.
- Texturas: ≤ +0,5 MiB netos (el atlas sustituye a los seis canvas).
- Programas: 0.

### Puertas

- `__table()` en las 66 poses: −5 draws confirmados en todas, frente a la tabla de la RC, ANTES de que se integre D2-2
- `test/groveLayout.test.ts`: ≤ 2 draws y ≤ 18k tri en vista, 0 emisores de sombra, 0 `alphaTest`, 0 texturas, 0 intrusiones; la cordillera conserva la cuenta de llamadas a `rngTerrain`
- `__semanticDiff` limitado a `neon-signs*`, `grove-*` y `horizon-peaks`; `data-art023` sin cambios
- Capturas de las 5 poses y de la hoja C-D-F (estaciones del año); la prueba «nombrar las cuatro estaciones» no baja de 5 de 7 en la re-prueba
- Neón: dotonbori-cab-night y la cámara de andén de Dōtonbori idénticos a la vista con `?neonatlas=off` frente al defecto (luma ±1)
- Vídeo de 10 s (Yui) en Nara y Takayama: sin centelleo de borde de copa ni pop en el 60 % central; CCTV 05/06/11 sin copas flotando

### Vetos que toca

- Levanta VEG-2 («relleno sin medir»), que vetaron Marco, Lena, Aiko, Sam y Yui, SOLO con su contrato medible: `groveContract`, diff de hash limitado y verificación en las 33 poses. Necesita la firma de esos cinco.
- VEG-3 (excepciones de ocupación) sigue vetado: aquí no hay ninguna. VEG-5 no se toca.
- Neón: los mismos diseños; la regla de marcas y la de 20 u no cambian.
- No-regresión de Nara (art023) protegida por exclusión.

### Dependencias

- Commit 0: fusibles `neonatlas`, `groves`, `ridge` y `crowns`, y flujos 'groves' y 'ridge'.
- No depende de nadie. Es el SEGUNDO en el orden de merge, porque su ahorro de neón financia los draws nocturnos de D2-2 y D2-5 en fukuoka-platform-2200.

### Votos y condiciones

- **Aiko Tanabe** — a favor con condición: Levanto mi veto VEG-2 con el contrato medible que se propone. Los bosquetes tienen que leerse como masa que nace del suelo, no como pompones repetidos: la escala y el giro de cada instancia salen de `worldStream('groves')`, con una variación de altura de al menos ±30 % dentro de cada bosquete. La base queda hundida bajo `groundHeightAt`/`terrainRelief`, y el test lo comprueba vértice a vértice: 0 copas con la base por encima del suelo. El neón se integra y se comprueba (−5 draws en las 66 poses) ANTES que los bosquetes, en un commit aparte. Ningún bosquete dentro del cono de 300 u de Nara: la captura nara-cab-day con `?groves=off` y por defecto tiene que ser idéntica en el 60 % central.
- **Marco Ferretti** — a favor con condición: Levanto mi veto VEG-2 solo con `groveContract` invocado por el builder (≤ 2 draws y ≤ 18k tri en vista, ≤ 80k en el anillo, 0 emisores de sombra, 0 alphaTest, 0 texturas) y verificado en las 66 poses, no en una muestra. Neón: es el primer commit y se mide aislado. El atlas lleva padding de al menos 4 px por celda y un nivel de mip máximo que evite el sangrado entre las 6 celdas. La memoria neta de textura queda ≤ +0,5 MiB, y la luma de dotonbori-cab-night queda en ±1 con `?neonatlas=off`. `neon-sign-shadow` es idéntico, y `rngSignage` y `rngTerrain` conservan su cuenta de llamadas (test). Cordillera: sigue siendo 1 draw y ≤ +4k tri netos, y sin `castShadow`.
- **Yui Sakamoto** — a favor con condición: Retiro mi veto VEG-2 y lo cambio por estas condiciones. (a) Bosquetes: su instanceColor queda dentro de la banda de tono de pine-foliage/scrub y su valor medio a mediodía es ≥ 10/255 más oscuro que la pradera que los rodea, para que lean como masa y no como recorte. El rojo de arce y la nieve se repintan por registerPool y la prueba de las cuatro estaciones sigue en ≥ 5 de 7. (b) Ninguna copa por debajo de 3 px proyectados a su distancia máxima de vista (se agranda el lote o no se planta), sin centelleo de borde en el vídeo de 10 s. (c) Cordillera: las tres capas suben de valor de forma monótona hacia el color de la niebla del horizonte, y ninguna capa queda más clara que el cielo inmediatamente encima de ella en mediodía, crepúsculo e invierno. Se comprueba en kiyomizu-exterior-dusk, takayama-cab-day-4x3 y la hoja C-D-F. (d) Neón: diferencia de luma ±1 confirmada antes de cualquier otro cambio de este paquete, en un commit separado.
- **Diego Reyes** — a favor con condición: El cono de visión libre de los bosquetes se aplica en TODAS las estaciones de los tramos quiet y green, no solo en Nara: 300 u hacia la estación, más los mismos conos que pido en D2-2 para cada paso a nivel (260 u y mientras suena la campana) y cada portal de túnel (150 u). Los pasos a nivel rurales están justo en esos tramos. Lo comprueba test/groveLayout.test.ts, con 0 oclusiones. La fusión del neón conserva rngSignage idéntico y la cordillera no tapa el portal de ningún túnel. Fila del relámpago (fila 4): la cordillera nueva no cambia el instante ni la zona del destello respecto al trueno, comprobado en un clip con sonido.
- **Haruto Endo** — a favor con condición: (a) Fuji sigue siendo singular: ninguna instancia de la cordillera nueva supera el 70 % de su altura aparente ni lo ocluye en las poses donde hoy se ve; se comprueba con captura antes/después y `?ridge=legacy`. (b) 屋敷林 solo pegado a caseríos existentes (Scenery) y en el lado norte/oeste de la casa, que es donde se planta como cortavientos; 雑木林 en quiet/green. Comprobable en `groveLayout.ts` como regla de orientación, con test. (c) Ningún bosquete dentro de 20 u de borde de andén ni ocultando torii o recinto de santuario existente desde la cámara de cabina; un bosquete detrás de un santuario (鎮守の杜) es correcto, delante no. (d) El −5 de neón se confirma en las 66 poses antes de que entre D2-2, como dice la puerta.
- **Lena Vogt** — a favor con condición: Firmo el levantamiento de VEG-2 con su contrato, y añado: (a) ningún bosquete ni copa corta la línea de visión desde el ojo del maquinista a los carteles de vía (límite de velocidad, distancia, 駅名標) desde 300 u antes del cartel; lo comprueba test/groveLayout.test.ts igual que la sincronía de Diego. (b) La prueba «familia en la cámara de andén monocroma» no baja de los 3 jueces actuales y «nombrar las cuatro estaciones» se mantiene en ≥ 5 de 7. (c) El atlas de neón no cambia las letras ni el tamaño de ningún rótulo: el texto horneado es diegético y no se traduce.
- **Sam Okafor** — a favor con condición: El neón en una sola malla va en el PRIMER commit, solo, y con `?neonatlas=off` frente al defecto: −5 draws en las 66 poses, luma ±1 en dotonbori-cab-night y en su andén, y `rngSignage` con el mismo número de llamadas (comprobado en un test). Firmo el levantamiento de VEG-2 únicamente con `groveContract` invocado desde el builder: ≤ 2 draws y ≤ 18k tri en vista, 0 emisores de sombra y semanticDiff limitado a `neon-signs*`, `grove-*` y `horizon-peaks`. Si falta alguna de las otras cuatro firmas, entran el neón y la cordillera, y los bosquetes se quedan fuera.

## D2-4 · Acabado de la candidata: los defectos que los jueces vieron en 0.2.4 (doble cubierta de Tokio, noche de Nagoya, verde lima)

*Propuesto por: Aiko Tanabe, Yui Sakamoto, Marco Ferretti.*

### Qué se ve

- En tokyo-platform-cctv desaparecen la «cuña naranja» suelta en mitad del andén y la doble cubierta (par-08-y, anotadas por Aiko, Marco y Yui). La doble cubierta está en la lista de suspensos del veto de acabado.
- En nagoya-cab-night, el suelo deja de quedar gris claro contra el cielo (par-09-y): la ciudad brilla y el solar no.
- En nara-cab-day, la pradera deja el verde lima casi quemado (par-11-x) sin perder la primavera.
- Las barras blancas arriba del parabrisas (par-01-y) se identifican por coordenadas. Solo se corrigen aquí si caen en ficheros de este paquete.

### Cómo se construye

Ficheros propios (exclusivos):
- `src/game/stationkit/terminal.ts` (y la capa común de `StationKit.ts` SOLO si la doble cubierta nace ahí);
- `src/game/zoneAmbience.ts`;
- `src/game/terrainMaterial.ts`.

(1) Andén de Tokio. Localizar por coordenadas qué pieza es la cuña naranja y qué dos planos forman la doble cubierta. Retirar o recolocar la pieza en la receta terminal, respetando la regla 6 de 0.2.4: la capa común la pone el núcleo y no se duplica. Fusible `?terminalfix=legacy`.

(2) Noche de Nagoya. Bajar el valor nocturno del suelo SOLO en business:
- vía `fogTintNight`/`fogTintWNight` del perfil de distrito, o el albedo nocturno del suelo mineral en `terrainMaterial.ts`;
- el tono de distrito sigue viajando en `aTerrOrg`/`aTerrMin`, no en el búfer de color que repintan las estaciones del año;
- objetivo: luma media del parabrisas de nagoya-cab-night ≤ +10 % sobre 0.2.3. Hoy está en +13 % y suspende.
Fusible `?nightground=legacy`.

(3) Verde lima. Bajar el croma del `groundTone` del distrito green (0x4d8034) en primavera y verano, sin tocar el valor y sin acercar primavera a verano. Fusible `?greentone=legacy`.

(4) Barras del parabrisas: solo diagnóstico, que se anota en el acta. Si son la cabina, quedan fuera (CAB vetado). Si son la catenaria o las nubes, se pasan a quien sea su dueño en el siguiente ciclo.

Nada de `Math.random`. Ningún sorteo nuevo.

### Presupuesto (topes duros)

- Draws: 0.
- Triángulos: ≤ +2k. El kit sigue en ≤ 2 draws y ≤ 2.800 tri por estación, más ≤ 300 de capa común.
- Pase de sombra: 0 draws y 0 tri.
- Texturas: 0.
- Programas: 0. Solo cambian valores de uniform y de color de vértice; ni un define ni una lectura nueva en el shader de terreno.

### Puertas

- `stationKitContract` verde en las 30 estaciones (el test carga todas las recetas)
- Captura tokyo-platform-cctv: ningún juez del equipo nombra la cuña ni la doble cubierta; vídeo de 10 s de Yui sin doble cubierta
- Luma media nocturna del parabrisas: Nagoya ≤ +10 % sobre 0.2.3 y Dōtonbori sin cambios (±3 %); las dos noches siguen distinguiéndose a ciegas (≥ 5 de 7)
- Hoja C-D-F: «nombrar las cuatro estaciones» no baja de 5 de 7; `data-art023` (Nara) y `data-art021` sin cambios
- `__semanticDiff` limitado al grupo del kit de Tokio y, si el fingerprint recoge los atributos de terreno, a ese grupo, declarado

### Vetos que toca

Toca la no-regresión: estaciones del año, Nara y art023, y las dos noches distinguibles. No toca el tone mapper (vetado): el ajuste es de escena, no de cámara.

SUE-3 sigue en pie: el shader del terreno no gana líneas ni lecturas, solo cambian valores.

Acaba con un suspenso del veto de acabado de Yui (la doble cubierta) y con la puerta «noche intacta», hoy suspendida en Nagoya.

### Dependencias

Commit 0: fusibles `terminalfix`, `nightground` y `greentone`. No depende de nadie. Va cuarto en el orden de merge. Su medida nocturna de Nagoya se repite después de D2-1 y D2-2, que añaden luz de fachada.

### Votos y condiciones

- **Aiko Tanabe** — a favor con condición: La corrección de la doble cubierta y de la cuña naranja de Tokio se valida desde las TRES cámaras (cabina al llegar, exterior y andén CCTV), no solo desde tokyo-platform-cctv: es la regla 4 de AGENTS. La bajada de croma del verde de Nara se mide en la hoja C-D-F: primavera y verano siguen separándose (al menos 5 de 7 al nombrarlas) y la saturación media de la pradera de nara-cab-day baja al menos un 15 % sin bajar su valor.
- **Marco Ferretti** — a favor con condición: 0 draws, 0 programas y 0 texturas. Esto se comprueba con `__table()` idéntico a la RC salvo tri ≤ +2k en tokyo-platform-*. Solo cambian valores de uniform o color, sin ningún `#define` nuevo en `terrainMaterial.ts`. `stationKitContract` verde en las 30 estaciones. La luma nocturna de Nagoya (≤ +10 % sobre 0.2.3) se vuelve a medir después de integrar D2-1 y D2-2, y si se pasa, ese paquete no se cierra.
- **Yui Sakamoto** — a favor con condición: (a) greentone: baja el croma del verde de Nara sin acercar primavera a verano. ΔE2000 entre el suelo de primavera y el de verano en nara-cab-day ≥ el valor medido en la RC, y la luma del suelo ±3 %. (b) La cuña naranja y la doble cubierta se corrigen en el fichero de su dueño: si nacen de la capa común de StationKit, se arreglan ahí una sola vez para las 30 estaciones y se prueba con la hoja de 30 estaciones, no con un parche en terminal.ts. Mi vídeo de 10 s en tokyo-platform-cctv, sin doble cubierta, es la puerta de mi veto de acabado.
- **Diego Reyes** — a favor con condición: Bajar el suelo nocturno de business no puede anular el oscurecimiento de lluvia mínimo (SUE-4, fila 5): el multiplicador gobernado por wetLingerSeconds sigue aplicándose sobre el valor nuevo. Puerta: clip con muted:false de «empieza a llover» y «escampa» en nagoya-cab-night, en el que el suelo se oscurece cuando empieza el sonido de lluvia, sin salto al escampar y con contraste mojado/seco ≥ 0.2.4. El arreglo de la doble cubierta de Tokio no mueve el punto de parada ni el rótulo de estación del maquinista: la fila de parada debe seguir sincronizada con el anuncio de llegada.
- **Haruto Endo** — a favor con condición: La 'cuña naranja' de Tokio se identifica por coordenadas y se clasifica ANTES de tocarla: si es un elemento ferroviario con función (marca de parada, 停止位置目標, rampa de embarque, señalización de capa común), se recoloca a su sitio reglamentario y no se borra; solo se retira si es un sobrante del kit. Se anota en el acta qué era. La doble cubierta se resuelve dejando una sola cubierta de la receta terminal, sin tocar la banda amarilla de seguridad ni las marcas de embarque.
- **Lena Vogt** — a favor.
- **Sam Okafor** — a favor con condición: La puerta de Nagoya (luma nocturna del parabrisas ≤ +10 % sobre 0.2.3) se vuelve a medir con el build INTEGRADO, después de D2-1 y D2-2, no solo en su worktree. Si la luz de fachada de D2-1 o los bajos de D2-2 la devuelven por encima de +10 %, se baja el `kanbanShare` de business o la energía de los bajos en business. No se aprieta más el suelo. La diagnosis de las barras del parabrisas queda anotada en el acta con su dueño.

### Resolución (implementación y revisión de D2-4)

Notas que el acta pedía dejar escritas (Haruto, Sam y el punto 4 del encargo):

- **Qué era la «cuña naranja».** El banco de viajeros de la familia terminal (`platformFurniture` en `stationkit/terminal.ts`, x = 10,6, z = −14 y +13): asiento y respaldo marrón cálido (0x6b4a32) sobre patas oscuras que se pierden en la sombra de la losa. A 8 u de la cámara de andén se leía como una forma naranja suelta. Clasificado antes de tocarlo: mobiliario de viajeros, sin función ferroviaria y sin ser un sobrante del kit. Por eso **no se retira ni se mueve**: se repinta como banco de acero (asiento pizarra 0x5a6670, patas del color de las columnas). El punto de parada, el 駅名標 del maquinista, la banda amarilla y las marcas de embarque no cambian.
- **Qué era la doble cubierta.** Los dos faldones del lucernario de `trussCanopy` (Tokio y Otaru) terminaban en el acristalamiento del lucernario y dejaban 1,7 u de su cara inferior, clara y plana, entre dos pendientes oscuras. Ahora llegan a la cumbrera, igual que siempre los dibujó el LOD1: mismas cajas y mismos triángulos. Se arregla en la receta terminal porque nace ahí, no en la capa común.
- **Barras blancas del parabrisas (par-01-y = tokyo-cab-day-4x3).** Son las bases de los cúmulos de `Scenery.buildClouds` que corta el marco superior del parabrisas (x 280–440, y 155–185 a 640×480). Comprobado: al ocultar `cloudsMesh`, desaparecen y no cambia nada más. No es cabina, catenaria ni D2-4. **Dueño: el cielo/nubes (`Scenery.buildClouds`)**, para el siguiente ciclo.
- **Alcance de `nightground`.** Se aplica a business y a downtown (Nagoya es downtown): son 12 de 30 estaciones (Tokio, Yokohama, Susukino, Fukuoka, Nagoya, Sendai, Otaru, Shizuoka, Kawasaki, Himeji, Shinsekai y Ginza). Desde cabina se mide el suelo 300 u por delante. Desde la órbita y el andén, el suelo que rodea al tren: en la revisión se vio que el adelanto también oscurecía de noche la órbita de Enoshima, Chukagai y Dōtonbori, y se corrigió. Luma nocturna del parabrisas (fusibles apagados → por defecto): Nagoya 66,68 → 63,95, Susukino 78,42 → 75,75 y Fukuoka 53,25 → 49,90. Dōtonbori 57,35 → 57,35, y las órbitas nocturnas de Dōtonbori, Enoshima, Chukagai y Kobe dan 0,0 %. Los docstrings de `nightGround` y `greenTone` en `gfxFlags.ts` dicen «business districts» y «green districts»: el alcance real es el que se describe aquí y en el punto siguiente. Se corrigen al integrar, porque `gfxFlags.ts` no es de este paquete.
- **Alcance de `greentone`.** Afecta a las estaciones de Nara y Nishiki, no al distrito green, y solo en primavera y verano. En otoño e invierno el atributo del suelo vuelve a ser el de la RC (en otoño el mismo cociente volvía salmón la paja; lo encontró la revisión). El resto del anillo shitamachi (Takayama, Kanazawa…) conserva su verde lima. **Deuda anotada para el dueño del verde del corredor** (`terrainArt` `TERRAIN_ALBEDO.corridor` / `seasonLook` `FRESH_GAIN`), para el siguiente ciclo.
- **Nagoya de noche: margen de 0,5 puntos** (+9,5 % sobre 58,4 con tope +10 %). Se repite con el build integrado tras D2-1 y D2-2. Si se pasa, se actúa sobre `kanbanShare` o los bajos de business (Sam), o sobre `fogTintNight`/`fogTintWNight` de downtown/business. No se toca `NIGHT_GROUND_CITY`.
- **Remedido con el build integrado** (D2-1 + D2-3 + D2-2 + D2-4, 2026-12-01, mismo arnés): nagoya-cab-night **63,41** = +8,6 % sobre 58,4 (tope +10 %: cumple, con 0,8 puntos de margen); con `?nightground=legacy`, 65,83; con todos los fusibles de la tanda apagados, 66,68 (la candidata). dotonbori-cab-night 62,23 frente a 57,35 de la candidata: sube un 8,5 % porque la calle youth del tejido queda encendida de noche, que es lo que D2-2 buscaba.

## D2-5 · Calles como geometría entre las manzanas: C13/SUE-3 levantado con cuatro condiciones

> **Resolución (2026-12-01): D2-5 NO ENTRA.** Implementado en `rc/d2-5-calles`
> (`e0509d1`), revisado por un revisor de código y una mirada independiente,
> con una ronda de arreglos: los dos revisores dijeron «no entra» y su
> ingeniero lo recomendó también. No cumple su función visual (0 px de calle en
> tokyo-platform-cctv, fukuoka-cab-day-4x3 y kamakura-cab-day-4x3; entre 0,016 %
> y 0,06 % del fotograma en las demás poses de cabina; las trece poses, 10 de
> 10 para la mirada independiente) ni la prueba de acabado de Yui (saltos de
> 26–99 px en el 60 % central al entrar una calle por el corte, en
> `quality=low`), y Yui (a) y (c) no se pueden cumplir sin tocar el sombreador
> del terreno. Sí cumplía coste, determinismo, extremos y exclusiones. Aplicada
> la cláusula del acta: cae sin bloquear la tanda. El fusible `streets` queda
> reservado y apagado. Detalle en `docs/SISTEMAS-0.2.4.md` §9.


*Propuesto por: Aiko Tanabe, Marco Ferretti, Yui Sakamoto.*

### Qué se ve

En los huecos que deja el tejido de D2-2 aparecen calles transversales de asfalto, de 6–10 u, que salen de la valla del corredor hacia la segunda fila. Detrás de la primera fila corre una calle paralela de servicio de 6 u con bordillo claro.

El «solar liso con torres» pasa a leerse como barrio: suelo con dirección y fuga, y cada bloque toca algo. De noche, las calles oscurecen la franja de suelo que hoy brilla.

Poses: tokyo-platform-cctv (el llano izquierdo, la «mancha borrosa»), fukuoka-cab-day-4x3, tokyo-cab-day-4x3, nagoya-cab-day, kamakura-cab-day-4x3 (lado de tierra), nagoya-cab-night y dotonbori-cab-night.

### Cómo se construye

Ficheros propios (exclusivos):
- `src/game/Trackside.ts`: reutiliza su troceo en `CORRIDOR.chunks` y su prueba de visibilidad por trozo;
- nuevos `src/game/streetLayout.ts` (puro), `src/game/streetContract.ts` y `test/streetLayout.test.ts`.

Lee `getFabricLots()` de D2-2 sin modificarlo y sin pedir flujo propio.

Disposición:
- Las calles nacen SOLO de los lotes: un hueco entre lotes consecutivos del mismo lado, con edificios a los dos lados, es una calle transversal. Una calle paralela solo donde la fila 1 sigue continua durante ≥ 3 lotes.
- Nunca hay calle sin manzanas que la expliquen.

Geometría:
- cintas pegadas al relieve con `groundHeightAt`, con la MISMA función y el MISMO paso que el terreno, muestreadas cada 4 u;
- +0,04 u de altura y `polygonOffset` en un `clone()` del material del corredor (`makeArtMaterial('opaque')`): el offset es estado GL, no programa, así que no hay programa nuevo;
- solo asfalto y bordillo (≥ 0,6 u): sin línea central, sin pasos de cebra, sin textura, sin `alphaTest`;
- el color sale del `groundTone` del distrito vía AmbienceTrack/`zoneAmbience` (condición de Diego), con un contraste bajo contra el suelo mineral.

Mallas:
- fusionadas por trozo de fracción de vía, con `castShadow = false` y `receiveShadow = true`;
- `tagGroup('city-streets')`;
- visibles según la misma prueba de trozos del corredor, con su propio corte, que alcanza hasta la segunda fila.

Exclusiones: carcasas (`shells.propBlocked`), `PLATFORM_GEOM`/`insidePlatformKeepOut`, la carretera, la trinchera y los pasos a nivel.

El shader de terreno no se toca. Fusible `?streets=off`. El contrato `assertStreetBudget` se invoca desde el builder.

### Presupuesto (topes duros)

- Draws: ≤ +2 en vista, de día y de noche. En fukuoka-platform-2200, D2-2 + D2-5 ≤ +2 sobre la RC, cubierto por el −5 de D2-3.
- Triángulos: ≤ 10k en vista y ≤ 45k en el anillo.
- Pase de sombra: 0 draws y 0 tri.
- Texturas: 0.
- Programas: 0 (clon del material del kit; la cuenta de `__table()` no cambia).
- GPU: neutra o mejor. Sustituye fragmentos del terreno de tres escalas por color de vértice; se mide con el mismo protocolo ×3.

### Puertas

- Prueba de acabado de Yui ANTES del merge: vídeo de 10 s a 80 km/h en tokyo-platform-cctv y fukuoka-cab-day, también en `?quality=low` (sin MSAA). Cero centelleo, z-fight, cintas flotando o hundidas, o salto de trozo en el 60 % central. Si falla, el paquete no entra
- `test/streetLayout.test.ts`: 0 calles sin lotes a ambos lados, 0 intrusiones, anchuras mínimas, ≤ 2 draws y ≤ 10k tri en vista, 0 emisores de sombra
- `__semanticDiff` limitado a `city-streets`
- `__table()` en las 66 poses dentro del libro de cuentas conjunto (neto ≤ +2 por pose y ≤ 0 en fukuoka-platform-2200)
- Capturas de las 7 poses y de la CCTV en B/N; la luma nocturna de Nagoya se mide (se espera que baje) y no se promete

### Vetos que toca

Levanta SUE-3/C13 («sin parcelas, juntas ni textura de tier»), vetado por Aiko, Yui, Lena, Marco y Haruto, SOLO con estas cuatro condiciones escritas en el acta:
1. El shader de terreno no gana ni una línea ni una lectura.
2. Toda calle es geometría y solo existe donde D2-2 plantó manzanas a los dos lados.
3. Nada fino: calles ≥ 6 u y bordillo ≥ 0,6 u, sin línea central ni cebras.
4. Yui pasa su prueba de acabado antes del merge.

Además, el color por distrito sale de AmbienceTrack (condición de Diego en C13). Si Aiko, Yui y Lena no firman, el paquete no entra y D2-1 a D2-4 valen solos.

### Dependencias

- Commit 0: fusible `streets` y firma de `cityFabricTypes.ts`. Se desarrolla contra un fixture de `FabricLot` con esa firma.
- Merge el ÚLTIMO, después de D2-2 (sin lotes no hay calles; si D2-2 cae, D2-5 cae) y de D2-3 (ahorro de draws nocturnos).
- Si `Trackside` no tiene acceso a `ShellClearance`, el cableado de una línea en Game.ts lo hace producción en el commit 0.

### Votos y condiciones

- **Aiko Tanabe** — a favor con condición: Levanto mi veto SUE-3/C13 con las cuatro condiciones del acta y una quinta: ninguna calle termina a la vista en la llanura. Todo extremo de cinta muere contra un lote, contra la valla del corredor o detrás de la fila 2, y el test lo comprueba geométricamente: 0 extremos libres. El contraste del asfalto contra el suelo mineral del distrito queda entre 0,08 y 0,20 de diferencia de luma lineal, para que se lea como dirección y no como raya pintada. Si la prueba de acabado de Yui falla en `?quality=low`, el paquete no entra.
- **Marco Ferretti** — a favor con condición: Material: clon de `makeArtMaterial('opaque')`, que se pasa por `withAtmosphere()` antes del primer dibujo (`findUnhazed` limpio). `polygonOffset` y la cuenta de programas de `__table()` no cambian, comprobado en el barrido completo de horas. Draws: las cintas se fusionan por trozo de corredor y se miden en las 66 poses: ≤ +2 en vista y neto D2-2+D2-5 ≤ +2 sobre la RC (≤ 0 en fukuoka-platform-2200 tras el −5 de D2-3). Si la prueba de trozos deja más de 2 trozos visibles, se fusionan más trozos; el tope no se sube. 0 draws y 0 tri de sombra. GPU en cabina a mediodía neutra o mejor, intercalado ×3 con `?streets=off`. Sin D2-2 integrado no entra.
- **Yui Sakamoto** — a favor con condición: Retiro mi veto SUE-3/C13 con las cuatro condiciones del acta y añado tres de jerarquía y acabado. (a) Contraste: la calle frente al suelo mineral queda entre 4 y 12/255 de luma media a mediodía, y el bordillo nunca más claro que la línea de borde de andén ni que el balasto. La vía y el andén siguen siendo los elementos lineales más salientes del cuadro. Se comprueba en tokyo-platform-cctv en color y en B/N. (b) Sin z-fight ni cinta flotante hasta 110 u (fin de la fila 2) en ?quality=low, en mi vídeo de 10 s a 80 km/h. Si hace falta más offset del que permite +0,04 u, la calle no se dibuja más allá de esa distancia en lugar de subirla. (c) Las cintas reciben la misma atmósfera que el terreno (withAtmosphere / material clonado con niebla). A 100 u, su diferencia de luma con el suelo cae al menos a la mitad que a 20 u, para que no aparezcan líneas nítidas en el plano lejano.
- **Diego Reyes** — a favor con condición: Además de las cuatro condiciones del acta y del color sacado de zoneAmbience/AmbienceTrack (mi condición de C13), el asfalto de las calles recibe el MISMO multiplicador de lluvia mínimo (SUE-4, wetLingerSeconds) que el suelo. Si no, la calle queda seca mientras suena la lluvia y el terreno de al lado se moja. Se hace como uniform o color del clon del material, sin programa nuevo. Puerta: clip con muted:false de «empieza a llover» en tokyo-platform-cctv y fukuoka-cab-day, con suelo y calles oscureciéndose a la vez. Ninguna calle desemboca en un paso a nivel ni lo tapa: la exclusión de pasos a nivel incluye la aproximación de 260 u en la línea de visión.
- **Haruto Endo** — a favor con condición: Mantengo el motivo de mi veto SUE-3 como condiciones, además de las cuatro del acta: (a) ninguna calle toca ni aparenta cruzar la vía fuera de un 踏切 existente; las transversales terminan ≥ 2 u antes de la valla del corredor, comprobado en `streetLayout.test.ts`. (b) El asfalto japonés es gris neutro: el tono por distrito vía AmbienceTrack modula valor y como mucho un desvío de croma pequeño (ΔC* ≤ 4 respecto al gris), nunca calles teñidas de color de distrito; bordillo claro uniforme. (c) Ninguna marca vial (ni línea central, ni cebra, ni 止まれ pintado) — confirmado. (d) Si D2-2 aplica mi condición de altura baja en Kioto, la calle paralela de servicio de 6 u no entra en los distritos de caserío histórico donde no hay fila continua.
- **Lena Vogt** — a favor con condición: Firmo el levantamiento de SUE-3/C13 con sus cuatro condiciones y añado dos de accesibilidad. (1) En B/N (CCTV y una conversión a gris de fukuoka-cab-day), ni la calle paralela de servicio ni su bordillo pueden leerse como vía o borde de andén: el contraste de luminancia bordillo/asfalto es menor que el de la línea amarilla del andén frente a la losa, y ninguna calle transversal toca la valla del corredor con un aspecto de paso a nivel. Se comprueba por rectángulo y con la mirada a ciegas de ≥ 5 de 7. (2) La prueba de acabado de Yui también se hace en una pantalla de teléfono real o a 667×375 con DPR 1,5 y quality=low, no solo en escritorio, porque ahí aparecen el z-fight y el centelleo de las cintas.
- **Sam Okafor** — a favor con condición: Solo entra si se cumplen las cuatro condiciones de SUE-3 escritas en el acta, con las firmas de Aiko, Yui y Lena y la prueba de acabado de Yui aprobada antes del merge (vídeo a 80 km/h, también en `?quality=low`). Además, D2-2 tiene que haber entrado. `?streets=off` debe dejar `__table()` idéntico al build sin D2-5. Si cualquiera de estas cosas falla, el paquete cae sin bloquear la tanda.

## Fuera de alcance

- Tocar la cabina o el encuadre (CAB-03/04/05 y FOV 68 como no-regresión). Es el techo estructural del ×4: la mitad de once poses es una cabina idéntica antes y después. Se eleva a Rubén como decisión, no como paquete.
- Meter el tejido en los pools `city-buildings-*` (variante de Aiko, Marco y Diego). Esos pools proyectan sombra y se dibujan enteros en el pase de sombra: +30k tri de sombra rompen el tope de 70k (hoy 64,6k). Tampoco entra quitar la cara inferior de las cajas existentes para hacer sitio.
- Arreglos de P3 de Aiko que la CLAVE sitúa en 0.2.3 y que la 0.2.4 ya resolvió: la base de las torres del anillo comida por la bruma (atmosphere.ts), el rebote en el intradós de la marquesina y las losas negras inclinadas. Si reaparecen en la re-prueba, vuelven.
- Más pilonos de neón de aproximación entre 120 y 480 u (Diego). Los absorben los rótulos de fachada de D2-1 sobre el tejido de D2-2, y añadirlos desplazaría `rngSignage` o exigiría otro flujo y más instancias.
- Modular `aTerrMin` por ocupación del tejido para pintar asfalto en el suelo (Yui, matiz b), y cualquier banda analítica en el shader de terreno. Sigue bajo SUE-3; se reconsidera solo si D2-5 no entra.
- Coches, aparcamientos en explanada y pasos de cebra: otro pool, más draws y riesgo de acabado.
- Audio por zonas: veto P0 de Diego. Se anota en las notas de versión que una calle llena y muda hace más visible esa deuda.
- Volver a tocar la luz de la mañana o el orden de las horas: decisión cerrada en 0.2.4 a favor del sol cálido.
- El único programa nuevo admitido: queda en reserva de producción y ningún paquete lo tiene asignado.
- Cualquier etiqueta «×4» o «×3». Se declara solo con la re-prueba a ciegas de los siete, los vetos limpios, el libro de cuentas por pose y las dos sondas físicas del iPhone, que todavía no han medido ni la candidata.

## Comentarios de cada perfil

**Aiko Tanabe.** Las capturas confirman el diagnóstico. En fukuoka-cab-day y tokyo-platform-cctv, entre la valla y las torres solo hay suelo liso. En dotonbori-cab-night no se ve un solo rótulo. En nara-cab-day la pradera sale lima. El ×1,8 es falta de plano medio, no de acabado. D2-2 es el paquete que cuenta, y D2-1 y D2-5 multiplican lo que él aporta: por eso le pongo a D2-2 una puerta de ocupación de pantalla, no solo de presupuesto. Levanto mis vetos VEG-2 y SUE-3 y los convierto en condiciones medibles. Aun con los cinco paquetes, la mitad del cuadro en once poses es una cabina idéntica antes y después. Pido que el acta eleve a Rubén, de forma explícita y con capturas, la decisión sobre el encuadre y la cabina como único camino real hacia el ×4.

**Marco Ferretti.** Voto como responsable de rendimiento. Los cinco paquetes entran, pero con condiciones medibles. Ninguno rompe algo que no se pueda salvar con una condición. Comprobado en el código: los pools `city-buildings-*` proyectan sombra (City.ts:273). Por eso es correcto meter el tejido en pools propios sin sombra. Los 6 pools de neón (Scenery.ts:1997) son 6 draws que abarcan el anillo, así que la fusión de D2-3 es dinero real para la noche de Fukuoka. Tres condiciones transversales. (1) El ms de GPU en cabina a mediodía ya suspende (×1,17). La suma de D2-1+D2-2+D2-5 no puede pasar de +6 % en escritorio, medida intercalada ×3 con los fusibles. (2) Ninguna cifra del libro de cuentas se acepta estimada: todas salen de `__table()` en las 66 poses, y el integrador re-captura cost-table.json tras cada merge, en el orden D2-1 → D2-3 → D2-2 → D2-4 → D2-5. (3) Nada de esto se etiqueta ni se da por aprobado en rendimiento hasta que corran las dos sondas del iPhone. Si una sonda falla, los primeros peldaños son `fabric=off` y `streets=off`, antes que la escalera C2. Así se atribuye el coste a lo nuevo y no se recorta lo ya certificado.

**Yui Sakamoto.** Lo he comprobado en las capturas after. En fukuoka-cab-day-4x3 hay una llanura lisa entre la valla y las torres, y en dotonbori-cab-night un solar gris claro sin un solo rótulo. El diagnóstico es correcto: lo que falta es plano medio y jerarquía, no limpieza. La tanda que más nos acerca es D2-1 + D2-2 + D2-5 juntas: rótulo, manzana y calle convierten el «solar con torres» en barrio. D2-3 da plano medio al lado verde y además paga la noche. Retiro mis vetos anteriores VEG-2 y SUE-3 y los convierto en condiciones medibles de valor, croma y acabado. Riesgo de paleta principal: tres capas nuevas de contraste (rótulos, bajos encendidos y bordillos) pueden quitarle el primer plano a la señalética de estación y a la vía. Por eso mis condiciones fijan esa jerarquía en números. Apoyo elevar a Rubén la cabina y el encuadre: sin eso, una estimación de ×2,4–2,8 me parece honesta.

**Diego Reyes.** Voto como Diego Reyes (sonido y sincronía). Apoyo la tanda entera: es la que más acerca el ×1,8, y todo lo que veo en riesgo se salva con condiciones comprobables, no con vetos. Tengo dos preocupaciones de oficio. (1) Hasta ahora, la línea de visión libre solo se garantiza hacia las estaciones. El tejido (D2-2), los bosquetes (D2-3) y las calles (D2-5) llenan justo los tramos donde están los pasos a nivel y los portales de túnel, cuyos sonidos (campana kan-kan, cambio de reverberación) necesitan que lo que suena se vea. Por eso pido los mismos conos para esos dos objetivos, verificados en los tests de disposición. (2) El oscurecimiento por lluvia mínimo (SUE-4) tiene que alcanzar a todo suelo nuevo o retocado: el de Nagoya (D2-4) y el asfalto (D2-5). Recuerdo además mi P0, que sigue vigente para toda la tanda: git diff de src/audio/, paClips, melodies y public/audio/pa vacío, y las llamadas audio.* de Game.ts con el mismo disparador. Y una calle llena y muda hace más visible la deuda de audio por zonas, que debe figurar en las notas de versión. Estoy de acuerdo con elevar a Rubén el techo de la cabina: sin tocarla, 24–28 es una estimación honesta y ninguna etiqueta ×4 ni ×3 debe aparecer antes de las sondas del iPhone, que tienen que correr con sonido activo.

**Haruto Endo.** Voto como Haruto Endo (rigor ferroviario y japonesidad). Lo he revisado contra las capturas de la candidata: dotonbori-cab-night tiene torres con ventanas pero ni un solo rótulo, y en tokyo-cab-day y en la CCTV de Tokio se ve el llano vacío entre la valla y las torres. El diagnóstico del acta es correcto. Apoyo los cinco paquetes, ninguno con veto. Mis condiciones tienen dos objetivos. El primero es que lo que llena ese hueco se lea como Japón y no como parque temático: pseudo-glifos que no parezcan kanji rotos, sin paleta de santuario, alturas bajas en el Kioto histórico y asfalto gris. El segundo es que no rompa la lectura ferroviaria: que se vean los postes y los pasos a nivel (踏切) a distancia de frenado, que ninguna calle parezca cruzar la vía fuera de un paso a nivel y que la cuña naranja de Tokio se identifique antes de borrarla. Comparto la estimación honesta de que la mediana queda en 24–28 y no en 40. El techo está en la cabina y el encuadre, y eso hay que llevárselo a Rubén.

**Lena Vogt.** Voto toda la tanda porque es la que más acerca el ×1,8 sin tocar lo que protegí (HUD, cabina, señales apagadas, nada de detección ni DPR adaptativo). Pongo condiciones de legibilidad y daltonismo en los paquetes que añaden contenido, no vetos. Tres avisos desde mi aspecto. (1) Ningún teléfono ha medido aún la candidata. La estimación de magnitud se hizo en imágenes de escritorio; mi protocolo del acta (móvil apaisado a 30 cm, ≥ 10 observadores, 5 de fuera) sigue pendiente, y a ese tamaño el plano medio pesa menos que en el monitor, así que el 24–28 previsto puede quedarse corto en el teléfono. (2) En la captura del HUD apaisado, la cabina y el HUD juntos tapan más de la mitad del cuadro. El techo estructural es real y Rubén debe decidirlo; si se reabre el encuadre, el tope sale del hueco real del HUD (rects del DOM y safe-area), no de un número a ojo. (3) Mis defectos de la sesión 2 que esta tanda no cubre: el crepúsculo y el alba no se distinguen (takayama-C, nagoya-B) y el suelo lejano de la CCTV con rayas que se leen como aliasing. Quedan anotados para el siguiente ciclo. Los pseudo-glifos sin carácter real me parecen bien también por idiomas: no hay texto que traducir ni kanji mal formado que un jugador japonés lea como error, siempre que Haruto lo revise.

**Sam Okafor.** Como productor, la verdad del release es lo primero. Esta tanda NO es el ×4. Mi estimación honesta con los cinco paquetes es una mediana de 24–28 (×2,4–2,8). Ningún texto de versión, nota ni pantalla dirá «×3» ni «×4» hasta la re-prueba a ciegas de los siete y las dos sondas del iPhone, que aún no han medido ni la RC. He comprobado en cost-table.json que las cuentas del acta cuadran: fukuoka-platform-1300 tiene 156 draws (tope 162), fukuoka-platform-2200 tiene 144 frente a una base de 146, la sombra llega como máximo a 19 draws, y las torres de City.ts proyectan sombra. Por eso el tejido va en pools que no proyectan. El orden de merge D2-1 → D2-3 → D2-2 → D2-4 → D2-5 no se discute: el ahorro de neón tiene que estar medido antes de gastar draws nocturnos. Producción hace el commit 0 (fusibles, flujos, `OPAQUE_ORDER.fabric` y la firma de `FabricLot`), y `worldReferences.ts` lo re-captura solo el integrador. La cabina y el encuadre, que son el techo estructural, suben a Rubén como decisión aparte.
