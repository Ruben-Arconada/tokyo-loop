import * as THREE from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BALLAST_ATLAS,
  BALLAST_PALETTE,
  BALLAST_SECTION,
  BALLAST_TILE_HALF_SPAN,
  BED_VERTS_PER_SEGMENT,
  RAIL_OFFSET,
  SLEEPER_BOARD,
  SLEEPER_PITCH,
  SLEEPER_WOOD,
  SLEEPERS_PER_TILE,
  WET,
  ballastU,
  buildBallastBed,
  lumaOf,
  nextWetness,
  paintBallastAtlas,
  ribbonIndicesPlusFirst,
  sleeperMeanLinear,
  srgbToLinear,
  wetMultiplier,
  type BedSample,
} from '../src/game/trackBed.ts'

// ————————————————————————————————————————————————————————————————
// The ballast bed shipped upside down for the game's whole life: the ribbon
// faced the ground, FrontSide culled it, and nobody ever saw gravel. That is
// a bug no type checker catches and no screenshot of "the same as yesterday"
// reveals, so the properties that make the bed VISIBLE — and that make it the
// right bed once it is — are pinned here as numbers.
// ————————————————————————————————————————————————————————————————

/** A straight (optionally graded) run of samples heading along `yaw`, one every 14 units like the real ring. */
function straight(yaw: number, grade = 0, count = 6): BedSample[] {
  const flat = Math.cos(Math.atan(grade))
  const tx = Math.sin(yaw) * flat
  const tz = Math.cos(yaw) * flat
  const ty = Math.sin(Math.atan(grade))
  const out: BedSample[] = []
  for (let i = 0; i < count; i++) {
    const d = i * 14
    out.push({ x: 100 + tx * d, y: 3 + ty * d, z: -40 + tz * d, tx, ty, tz, v: 37.6 + (d / SLEEPER_PITCH) / SLEEPERS_PER_TILE })
  }
  return out
}

/** Geometric normal of every triangle, from the index buffer — what backface culling actually tests. */
function triangleNormals(positions: ArrayLike<number>, indices: ArrayLike<number>): THREE.Vector3[] {
  const v = (i: number) => new THREE.Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2])
  const out: THREE.Vector3[] = []
  for (let i = 0; i < indices.length; i += 3) {
    const a = v(indices[i])
    const b = v(indices[i + 1])
    const c = v(indices[i + 2])
    out.push(b.sub(a).cross(c.sub(a)).normalize())
  }
  return out
}

const HEADINGS = [0, 1, 2.5, 4, 5.9]

test('el lecho mira al cielo en cualquier rumbo y en rampa', () => {
  for (const yaw of HEADINGS) {
    for (const grade of [0, 0.16, -0.14]) {
      const bed = buildBallastBed(straight(yaw, grade), () => false)
      const normals = triangleNormals(bed.positions, bed.indices)
      assert.equal(normals.length, 5 * 6, 'three quads per segment')
      for (const n of normals) assert.ok(n.y > 0.9, `yaw ${yaw} grade ${grade}: triangle faces y=${n.y.toFixed(3)}`)
    }
  }
})

test('el bobinado original (borde +normal primero, a,b,c,b,d,c) miraba al suelo — este test lo distingue', () => {
  // The bed exactly as Game.ts built it until now. If this ever starts
  // passing as "up", the check above has stopped being able to see the bug.
  for (const yaw of HEADINGS) {
    const s = straight(yaw)
    const positions: number[] = []
    for (const p of s) {
      const nx = -p.tz
      const nz = p.tx
      positions.push(p.x + nx * 4.2, p.y - 0.06, p.z + nz * 4.2, p.x - nx * 4.2, p.y - 0.06, p.z - nz * 4.2)
    }
    const indices: number[] = []
    for (let i = 0; i < s.length - 1; i++) {
      const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1
      indices.push(a, b, c, b, d, c)
    }
    for (const n of triangleNormals(positions, indices)) assert.ok(n.y < -0.9)
    // Same vertices, the index order the wear band now gets: up.
    for (const n of triangleNormals(positions, ribbonIndicesPlusFirst(s.length - 1))) assert.ok(n.y > 0.9)
  }
})

test('las normales almacenadas coinciden con las caras: coronación plana, hombros hacia fuera', () => {
  const samples = straight(0) // heading +z, so the track normal (−tz,0,tx) is −x
  const bed = buildBallastBed(samples, () => false)
  const faces = triangleNormals(bed.positions, bed.indices)
  for (let t = 0; t < faces.length; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = bed.indices[t * 3 + k]
      const stored = new THREE.Vector3(bed.normals[vi * 3], bed.normals[vi * 3 + 1], bed.normals[vi * 3 + 2])
      assert.ok(stored.dot(faces[t]) > 0.999, 'analytic normal matches its triangle')
    }
  }
  // Ring vertex order is −normal foot → +normal foot; with normal = −x that
  // puts vertex 0 at +x. Its shoulder must lean OUTWARD (+x), not into the bed.
  assert.ok(bed.positions[0] > samples[0].x + 4, 'first vertex is the −normal foot')
  assert.ok(bed.normals[0] > 0.2, '−normal shoulder leans away from the track')
  assert.ok(bed.normals[5 * 3] < -0.2, '+normal shoulder leans the other way')
  assert.ok(Math.abs(bed.normals[2 * 3]) < 1e-6 && bed.normals[2 * 3 + 1] > 0.999, 'crown is flat')
})

test('la sección es la acordada: coronación ±3,0 a −0,03 y pie ±4,7 a −0,56', () => {
  const samples = straight(0)
  const bed = buildBallastBed(samples, () => false)
  const lateral = (i: number) => -(bed.positions[i * 3] - samples[0].x) // normal is −x
  const drop = (i: number) => bed.positions[i * 3 + 1] - samples[0].y
  const ring = [0, 1, 2, 3, 4, 5].map((i) => [lateral(i), drop(i)])
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5, `${a} ≈ ${b}`)
  const expected = [[-4.7, -0.56], [-3, -0.03], [-3, -0.03], [3, -0.03], [3, -0.03], [4.7, -0.56]]
  ring.forEach(([l, d], i) => {
    close(l, expected[i][0])
    close(d, expected[i][1])
  })
  // Haruto's formation gate: crown between 1.15 and 1.45 car bodies wide (HALF_W = 2.15 in TrainConsist).
  const ratio = (BALLAST_SECTION.crownHalf * 2) / 4.3
  assert.ok(ratio >= 1.15 && ratio <= 1.45, `crown is ${ratio.toFixed(2)} car bodies`)
  // The foot must end UNDER the embankment crown (EMBANKMENT.crownDrop = −0.48) or a gap shows daylight.
  assert.ok(BALLAST_SECTION.footDrop < -0.48)
  // …and the boards must bed INTO the crown: bottom below it, top above it.
  const boardBottom = SLEEPER_BOARD.centreDrop - SLEEPER_BOARD.height / 2
  const boardTop = SLEEPER_BOARD.centreDrop + SLEEPER_BOARD.height / 2
  assert.ok(boardBottom < BALLAST_SECTION.crownDrop && BALLAST_SECTION.crownDrop < boardTop)
  // One atlas tile has to span the whole section with a hem to spare.
  assert.ok(BALLAST_TILE_HALF_SPAN > BALLAST_SECTION.footHalf)
})

test('uv: cada tramo en su baldosa, el túnel nunca en la de nieve, y v pequeño y continuo módulo 1', () => {
  const samples = straight(1.2, 0, 9)
  const covered = (s: number) => s >= 3 && s < 5
  const bed = buildBallastBed(samples, covered)
  const segments = samples.length - 1
  for (let s = 0; s < segments; s++) {
    for (let k = 0; k < BED_VERTS_PER_SEGMENT; k++) {
      const vi = s * BED_VERTS_PER_SEGMENT + k
      const uDry = bed.uvDry[vi * 2]
      const uSnow = bed.uvSnow[vi * 2]
      assert.ok(uDry > 0 && uDry < 0.5, 'dry mapping stays on the left tile')
      if (covered(s)) assert.equal(uSnow, uDry, 'a covered segment never moves')
      else assert.ok(Math.abs(uSnow - uDry - 0.5) < 1e-6 && uSnow < 1, 'open air moves onto the snow tile')
      assert.equal(bed.uvSnow[vi * 2 + 1], bed.uvDry[vi * 2 + 1])
      const v = bed.uvDry[vi * 2 + 1]
      assert.ok(v >= 0 && v < 3, `v stays small (${v})`)
    }
    if (s > 0) {
      // End of the previous segment and start of this one are the same ring:
      // their v may differ only by a whole number of tiles.
      const prevEnd = bed.uvDry[((s - 1) * BED_VERTS_PER_SEGMENT + 6) * 2 + 1]
      const start = bed.uvDry[(s * BED_VERTS_PER_SEGMENT) * 2 + 1]
      const diff = prevEnd - start
      assert.ok(Math.abs(diff - Math.round(diff)) < 1e-4, 'texture does not jump at a segment joint')
    }
  }
  // u is linear in the lateral offset and symmetric about the tile's centre.
  assert.ok(Math.abs(ballastU(0) - 0.25) < 1e-9)
  assert.ok(Math.abs(ballastU(2) - 0.25 - (0.25 - ballastU(-2))) < 1e-9)
})

// ── Artwork ─────────────────────────────────────────────────────────────────

const atlas = paintBallastAtlas()
const W = BALLAST_ATLAS.tileWidth
const H = BALLAST_ATLAS.height

/** Linear RGB of an atlas pixel (tile 0 = bare gravel, 1 = snow). */
function texel(tile: number, x: number, y: number): [number, number, number] {
  const o = (y * BALLAST_ATLAS.width + tile * W + x) * 4
  return [srgbToLinear(atlas[o]), srgbToLinear(atlas[o + 1]), srgbToLinear(atlas[o + 2])]
}
const lateralOf = (x: number) => (x + 0.5 - W / 2) / (W / (2 * BALLAST_TILE_HALF_SPAN))
/** Distance along the track from the nearest board centre, in units. */
const alongOf = (y: number) => {
  const a = ((y + 0.5) / H) * SLEEPERS_PER_TILE
  return Math.abs(a - Math.round(a)) * SLEEPER_PITCH
}
/** Mean linear colour of the pixels a predicate selects. */
function meanWhere(tile: number, pick: (lateral: number, along: number) => boolean): [number, number, number] {
  const sum = [0, 0, 0]
  let n = 0
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!pick(lateralOf(x), alongOf(y))) continue
      const c = texel(tile, x, y)
      sum[0] += c[0]
      sum[1] += c[1]
      sum[2] += c[2]
      n++
    }
  }
  assert.ok(n > 200, 'the predicate selected a real area')
  return [sum[0] / n, sum[1] / n, sum[2] / n]
}

const clearOfBoards = (along: number) => along > SLEEPER_BOARD.width / 2 + BALLAST_PALETTE.contactReach + 0.03
const board = sleeperMeanLinear()

test('el atlas es determinista y opaco', () => {
  const again = paintBallastAtlas()
  assert.equal(again.length, BALLAST_ATLAS.width * BALLAST_ATLAS.height * 4)
  assert.deepEqual(again, atlas)
  for (let i = 3; i < atlas.length; i += 4) if (atlas[i] !== 255) assert.fail('alpha below 255')
})

test('la huella pintada bajo cada tabla es la media EXACTA de la madera, en las dos baldosas', () => {
  // The mean the painter uses must be the colour three gives a board rolled at the middle of every range.
  const mid = new THREE.Color().setHSL(
    SLEEPER_WOOD.hue + SLEEPER_WOOD.hueSpan / 2,
    SLEEPER_WOOD.sat + SLEEPER_WOOD.satSpan / 2,
    SLEEPER_WOOD.light + SLEEPER_WOOD.lightSpan / 2,
  )
  assert.ok(Math.abs(mid.r - board[0]) < 1e-6 && Math.abs(mid.g - board[1]) < 1e-6 && Math.abs(mid.b - board[2]) < 1e-6)

  const under = (lateral: number, along: number) => Math.abs(lateral) < SLEEPER_BOARD.length / 2 - 0.05 && along < SLEEPER_BOARD.width / 2 - 0.05
  for (const tile of [0, 1]) {
    const m = meanWhere(tile, under)
    // 8-bit sRGB quantisation is the only error allowed: the footprint is flat paint.
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(m[c] - board[c]) / board[c] < 0.02, `tile ${tile} channel ${c}: ${m[c]} vs ${board[c]}`)
  }
  // Five boards per tile, on the rows where v = k/5: the first and last rows are both board (the tile wraps on one).
  assert.ok(alongOf(0) < 0.1 && alongOf(H - 1) < 0.1)
})

test('contraste de Haruto: la grava es parda y más oscura que la tabla; el hombro, un paso más claro', () => {
  const boardLuma = lumaOf(board)
  const fourFoot = meanWhere(0, (l, a) => Math.abs(l) < RAIL_OFFSET - 0.35 && clearOfBoards(a))
  const beside = meanWhere(0, (l, a) => Math.abs(l) > SLEEPER_BOARD.length / 2 + 0.35 && Math.abs(l) < BALLAST_SECTION.crownHalf - 0.3 && a >= 0)
  const shoulder = meanWhere(0, (l) => Math.abs(l) > BALLAST_SECTION.crownHalf + 0.3 && Math.abs(l) < 4.4)
  // The failure this guards: a bed at the board's own tone, where the ladder
  // and the honey braking guide dissolve. On screen the board reads ≈100 and
  // the gate is ≥20 under it; in albedo that is comfortably under 0.6×.
  assert.ok(lumaOf(fourFoot) < boardLuma * 0.5, `between the rails: ${(lumaOf(fourFoot) / boardLuma).toFixed(2)}× the board`)
  assert.ok(lumaOf(beside) < boardLuma * 0.6, `beside the heads: ${(lumaOf(beside) / boardLuma).toFixed(2)}× the board`)
  assert.ok(lumaOf(shoulder) > lumaOf(beside) * 1.15 && lumaOf(shoulder) < boardLuma, 'shoulder is lighter than the crown, still under the board')
  // Rust-brown, never olive or grey: red clearly over blue everywhere.
  for (const zone of [fourFoot, beside, shoulder]) assert.ok(zone[0] > zone[2] * 1.5)
  // The palette constants are the zone MEANS (grain is normalised in linear light).
  const want = [srgbToLinear(BALLAST_PALETTE.shoulder[0]), srgbToLinear(BALLAST_PALETTE.shoulder[1]), srgbToLinear(BALLAST_PALETTE.shoulder[2])]
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(shoulder[c] - want[c]) / want[c] < 0.06, `shoulder mean matches its palette entry (${c})`)
})

test('cada tabla lleva su sombra de contacto: la grava pegada a ella es más oscura que la del centro del hueco', () => {
  const lane = (l: number) => Math.abs(l) > RAIL_OFFSET + 0.35 && Math.abs(l) < SLEEPER_BOARD.length / 2 - 0.2
  const against = meanWhere(0, (l, a) => lane(l) && a > SLEEPER_BOARD.width / 2 + 0.01 && a < SLEEPER_BOARD.width / 2 + 0.06)
  const open = meanWhere(0, (l, a) => lane(l) && clearOfBoards(a))
  assert.ok(lumaOf(against) < lumaOf(open) * 0.75)
})

test('la baldosa de invierno: nieve entre las tablas, más clara que cualquier grava y casi neutra', () => {
  const outside = (l: number, a: number) => a > SLEEPER_BOARD.width / 2 + 0.02 || Math.abs(l) > SLEEPER_BOARD.length / 2 + 0.02
  const dry = meanWhere(0, outside)
  const snow = meanWhere(1, outside)
  assert.ok(lumaOf(snow) > lumaOf(dry) * 2.5)
  // Brighter than the bare boards, so the ladder still reads as dark on light…
  const fourFootSnow = meanWhere(1, (l, a) => Math.abs(l) < RAIL_OFFSET - 0.35 && clearOfBoards(a))
  assert.ok(lumaOf(fourFootSnow) > lumaOf(board) * 1.2)
  // …and near-neutral: the panel's standing complaint was snow that read sage
  // or violet. The albedo may lean a little warm (it cancels the blue sky
  // fill), never green, and never by more than a sixth.
  const shoulderSnow = meanWhere(1, (l) => Math.abs(l) > BALLAST_SECTION.crownHalf + 0.3 && Math.abs(l) < 4.4)
  const max = Math.max(...shoulderSnow)
  const min = Math.min(...shoulderSnow)
  assert.ok((max - min) / max < 0.17, 'shoulder snow has no strong colour cast')
  assert.ok(shoulderSnow[1] <= shoulderSnow[0] && shoulderSnow[2] <= shoulderSnow[1], 'and what cast there is runs warm, not sage or lilac')
})

// ── Wet weather ─────────────────────────────────────────────────────────────

test('mojado: sube en ≤5 s, se seca con el reloj de adherencia y nunca crece cuando ya no llueve', () => {
  let w = 0
  let t = 0
  while (w < 1 && t < 30) {
    w = nextWetness(w, true, WET.lingerSeconds, 1 / 60)
    t += 1 / 60
  }
  assert.ok(t <= 5, `soaked after ${t.toFixed(2)} s`)
  assert.equal(nextWetness(1, true, WET.lingerSeconds, 10), 1, 'clamped at soaked')

  // Drying is the linger countdown itself: half-way through it, half dry; at zero, dry.
  assert.equal(nextWetness(1, false, WET.lingerSeconds, 1 / 60), 1)
  assert.ok(Math.abs(nextWetness(1, false, WET.lingerSeconds / 2, 1 / 60) - 0.5) < 1e-9)
  assert.equal(nextWetness(0.3, false, 0, 1 / 60), 0)

  // A two-second shower: the ground must not go on darkening after it stops.
  const brief = nextWetness(0, true, WET.lingerSeconds, 2)
  assert.ok(brief > 0 && brief < 1)
  assert.equal(nextWetness(brief, false, WET.lingerSeconds, 1 / 60), brief)
  // …and it picks the countdown up once that has fallen to its level.
  assert.ok(nextWetness(brief, false, WET.lingerSeconds * brief * 0.5, 1 / 60) < brief)
})

test('mojado: los multiplicadores oscurecen lo que Diego pide y no tocan nada en seco', () => {
  for (const soaked of [WET.ballast, WET.sleepers, WET.ground, WET.embankment]) {
    assert.equal(wetMultiplier(0, soaked), 1)
    assert.equal(wetMultiplier(1, soaked), soaked)
    assert.ok(wetMultiplier(0.5, soaked) < 1 && wetMultiplier(0.5, soaked) > soaked)
    // ≥12 % of screen luma. Display encoding is roughly a 1/2.2 power of
    // linear light, so the albedo has to fall further than 12 %.
    assert.ok(1 - Math.pow(soaked, 1 / 2.2) >= 0.12, `${soaked} is a ${(100 * (1 - Math.pow(soaked, 1 / 2.2))).toFixed(1)} % drop on screen`)
  }
  // Bed and boards share one factor, or the painted footprints stop matching the real boards in the rain.
  assert.equal(WET.ballast, WET.sleepers)
})
