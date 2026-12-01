import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ART021_BUDGET,
  ART021_MODEL_LOD_DISTANCE,
  art021ModelMask,
  assertHybridArtBudget,
  assertStaticArtBudget,
  enforceHybridArtBudget,
  enforceStaticArtBudget,
  type Art021HybridReport,
  type Art021StaticReport,
} from '../src/game/art021Contract.ts'

const STATIC_OK: Art021StaticReport = {
  stations: ['susukino', 'nishiki'],
  meshes: 12,
  triangles: 49_128,
  designDrawsDay: 10,
  designDrawsWinter: 12,
}

const HYBRID_OK: Art021HybridReport = {
  figures: 26,
  draws: 6,
  triangles: 9_256,
  stations: [2, 3],
  wetUmbrellas: true,
}

test('el contrato acepta los informes reales de la rebanada 0.2.1', () => {
  assert.doesNotThrow(() => assertStaticArtBudget(STATIC_OK))
  assert.doesNotThrow(() => assertHybridArtBudget(HYBRID_OK))
})

test('un draw o triángulo de más pone rojo el contrato estático', () => {
  assert.throws(() => assertStaticArtBudget({ ...STATIC_OK, designDrawsDay: ART021_BUDGET.staticDrawsDay + 1 }), /draws de día/)
  assert.throws(() => assertStaticArtBudget({ ...STATIC_OK, triangles: ART021_BUDGET.staticTriangles + 1 }), /triángulos/)
})

test('la multitud híbrida no puede crecer en silencio', () => {
  assert.throws(() => assertHybridArtBudget({ ...HYBRID_OK, figures: 25 }), /figuras/)
  assert.throws(() => assertHybridArtBudget({ ...HYBRID_OK, draws: ART021_BUDGET.hybridDraws + 1 }), /draws/)
  assert.throws(() => assertHybridArtBudget({ ...HYBRID_OK, triangles: ART021_BUDGET.hybridTriangles + 1 }), /triángulos/)
  assert.throws(() => assertHybridArtBudget({ ...HYBRID_OK, wetUmbrellas: false }), /paraguas/)
})

test('un presupuesto excedido rompe dev pero producción avisa y conserva la escena', () => {
  const brokenHybrid = {
    ...HYBRID_OK,
    triangles: ART021_BUDGET.hybridTriangles + 1,
  }
  const brokenStatic = {
    ...STATIC_OK,
    triangles: ART021_BUDGET.staticTriangles + 1,
  }
  assert.throws(() => enforceHybridArtBudget(brokenHybrid, true), /triángulos/)
  assert.throws(() => enforceStaticArtBudget(brokenStatic, true), /triángulos/)

  const warnings: string[] = []
  assert.equal(enforceHybridArtBudget(brokenHybrid, false, (message) => { warnings.push(message) }), false)
  assert.equal(enforceStaticArtBudget(brokenStatic, false, (message) => { warnings.push(message) }), false)
  assert.equal(warnings.length, 2)
  assert.ok(warnings.every((message) => /triángulos/.test(message)))
})

test('el LOD devuelve los sprites a 300 m y activa solo la estación cercana', () => {
  const near = (ART021_MODEL_LOD_DISTANCE - 1) ** 2
  const far = (ART021_MODEL_LOD_DISTANCE + 1) ** 2
  assert.equal(art021ModelMask(far, far), 0)
  assert.equal(art021ModelMask(near, far), 1)
  assert.equal(art021ModelMask(far, near), 2)
  assert.equal(art021ModelMask(near, near), 3)
})

test('D5-2 Susukino: los bloques detrás de un cartel de aproximación conservan su vestido 0.2.1 (los carteles, donde Scenery los planta)', async () => {
  const { readFileSync } = await import('node:fs')
  // (ArtPass021 imports without extensions, as the browser build does: read as source.)
  const scenery = readFileSync(new URL('../src/game/Scenery.ts', import.meta.url), 'utf8')
  assert.match(scenery, /const DISTANCES = \[500, 250, 100\]/)
  const src = readFileSync(new URL('../src/game/ArtPass021.ts', import.meta.url), 'utf8')
  assert.match(src, /export const SUSUKINO_BOARD_DISTANCES = \[500, 250, 100\] as const/)
  // The facade's own box (KANBAN_APPROACH_BOX), the same rule as the facades' awnings.
  assert.match(src, /return inApproachBoardBox\(along, left, r\)\n/)
  // Asked AFTER the footprint is rolled (the dice are the same in both dresses), and the lit boxes lifted for the day glow the finished batch lost.
  assert.match(src, /const h = 15 \+ rng\(\) \* 22\n  \/\/ \(Asked after the dice of the footprint: they are the same in either dress\.\)\n[\s\S]{0,260}const finished = finishedAt\(0\)/)
  const lift = Number(/export const BACKED_LIFT = ([\d.]+)/.exec(src)![1])
  assert.ok(lift > 0 && lift < 1)
  assert.match(src, /const lit = \(c: number\) => \(!finished && glowless \? lifted\(c\) : c\)/)
})

test('A5-F7 · el toldo de la cara a la vía del borde de Susukino arranca junto a la pared por debajo de los 袖看板 (SODE.bottom, leída), con aire, y sigue por encima del escaparate', async () => {
  const { readFileSync } = await import('node:fs')
  const { SODE } = await import('../src/game/neonAtlas.ts')
  const src = readFileSync(new URL('../src/game/ArtPass021.ts', import.meta.url), 'utf8')
  // The signs' band is read from neonAtlas, never copied.
  assert.match(src, /import \{ SODE \} from '\.\/neonAtlas'/)
  assert.match(src, /const EDGE_AWNING_Y = SODE\.bottom - EDGE_AWNING\.air - \(EDGE_AWNING\.run \/ 2\) \* Math\.sin\(EDGE_AWNING\.slope\) - \(EDGE_AWNING\.thick \/ 2\) \* Math\.cos\(EDGE_AWNING\.slope\)/)
  assert.match(src, /opaque\.box\(frame, \[face \+ side \* EDGE_AWNING\.out, EDGE_AWNING_Y, 0\], \[EDGE_AWNING\.run, EDGE_AWNING\.thick, d \* 0\.7\], aw, \[0, 0, -side \* EDGE_AWNING\.slope\]\)/)
  assert.ok(!/\[face \+ side \* 0\.74, 2\.95, 0\]/.test(src), 'el toldo de 3,2 m junto a la pared ya no está')
  // The numbers, from the source: the plate's top edge at the wall, and its underside over the display window's head.
  const m = /const EDGE_AWNING = Object\.freeze\(\{ run: ([\d.]+), thick: ([\d.]+), slope: ([\d.]+), air: ([\d.]+), out: ([\d.]+) \}\)/.exec(src)
  assert.ok(m, 'EDGE_AWNING legible')
  const [run, thick, slope, air, out] = m!.slice(1).map(Number)
  assert.ok(air >= 0.05, 'con aire')
  const y = SODE.bottom - air - (run / 2) * Math.sin(slope) - (thick / 2) * Math.cos(slope)
  // A point of the plate's top face at distance x off the wall (the plate falls toward the line).
  const topAt = (x: number) => y + ((out - x) / Math.cos(slope)) * Math.sin(slope) + thick / 2 / Math.cos(slope)
  const bottomAt = (x: number) => topAt(x) - thick / Math.cos(slope)
  const wallTop = y + (run / 2) * Math.sin(slope) + (thick / 2) * Math.cos(slope)
  assert.ok(wallTop <= SODE.bottom - 0.05 + 1e-9, `arranque ${wallTop.toFixed(3)} ≥ ${SODE.bottom}`)
  // Where a sign can hang (SODE.wallGap off the wall and beyond) the plate is lower still.
  for (let x = SODE.wallGap; x < out + run / 2; x += 0.05) assert.ok(topAt(x) < SODE.bottom, `x ${x.toFixed(2)}: ${topAt(x).toFixed(3)}`)
  // The display window (1.55 ± 2.35 / 2, its pane 0.43 off the wall, its frame 0.04 further) stays under the plate.
  const head = 1.55 + 2.35 / 2
  assert.match(src, /glassPane\(lights, frame, \[face \+ side \* 0\.38, 1\.55, 0\], 'x', side, face \+ side \* 0\.43, d \* 0\.58, 2\.35, SUSUKINO_SHOP_GLASS\)/)
  for (const x of [0.43, 0.47]) assert.ok(bottomAt(x) > head, `escaparate a ${x}: ${bottomAt(x).toFixed(3)} > ${head}`)
  // The valance: hung from the plate's outer edge, its foot over the display window's transom (2.25).
  const v = /const EDGE_VALANCE = Object\.freeze\(\{ h: ([\d.]+), drop: ([\d.]+) \}\)/.exec(src)
  assert.ok(v, 'EDGE_VALANCE legible')
  const [vh, drop] = v!.slice(1).map(Number)
  assert.match(src, /const EDGE_VALANCE_Y = EDGE_AWNING_Y - EDGE_VALANCE\.drop/)
  assert.match(src, /opaque\.box\(frame, \[face \+ side \* 1\.44, EDGE_VALANCE_Y, 0\], \[0\.04, EDGE_VALANCE\.h, d \* 0\.7\]/)
  assert.match(src, /opaque\.add\(PLANE, frame, new THREE\.Vector3\(at, 2\.25, 0\)/)
  assert.ok(y - drop - vh / 2 > 2.25, `faldón ${(y - drop - vh / 2).toFixed(3)} sobre el travesaño`)
  const edgeBottom = y - (run / 2) * Math.sin(slope) - (thick / 2) * Math.cos(slope)
  assert.ok(y - drop + vh / 2 >= edgeBottom, 'el faldón cuelga del borde de la placa, sin hueco')
  // The fire escape on the same face (even variants): no step crosses the plate.
  // Its box: centre 0.48 off the wall, 0.65 across, FIRE_STEP.h high, z [-0.475d+0.1sd, -0.225d+0.1sd]; the plate spans ±0.35d.
  const f = /const FIRE_STEP = Object\.freeze\(\{ y0: ([\d.]+), rise: ([\d.]+), h: ([\d.]+) \}\)/.exec(src)
  assert.ok(f, 'FIRE_STEP legible')
  const [y0, rise, sh] = f!.slice(1).map(Number)
  assert.match(src, /if \(finished && stepUnderAwning\(s\)\) continue\n\s+opaque\.box\(frame, \[face \+ side \* 0\.48, FIRE_STEP\.y0 \+ s \* FIRE_STEP\.rise, -d \* 0\.35 \+ s \* d \* 0\.1\], \[0\.65, FIRE_STEP\.h, d \* 0\.25\]/)
  const half = (run / 2) * Math.sin(slope) + (thick / 2) * Math.cos(slope)
  const band = [y - half - air, y + half + air]
  const skipped: number[] = []
  for (let st = 0; st < 7; st++) {
    const sy = y0 + st * rise
    const zLo = -0.35 - 0.125 + st * 0.1, zHi = -0.35 + 0.125 + st * 0.1
    const crossesZ = zHi > -0.35 && zLo < 0.35
    // The plate's real faces over the step's x range (0.155–0.805 off the wall).
    let hits = false
    for (let x = 0.48 - 0.325; x <= 0.48 + 0.325 + 1e-9; x += 0.01) if (sy + sh / 2 > bottomAt(x) && sy - sh / 2 < topAt(x)) hits = true
    const inBand = sy + sh / 2 > band[0] && sy - sh / 2 < band[1]
    if (hits && crossesZ) assert.ok(inBand, `peldaño ${st} cruza la placa fuera de la banda`)
    if (inBand) skipped.push(st)
  }
  assert.deepEqual(skipped, [1], 'solo el segundo peldaño se omite junto al toldo')
})
