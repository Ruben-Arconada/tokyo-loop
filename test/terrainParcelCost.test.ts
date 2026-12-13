import test from 'node:test'
import assert from 'node:assert/strict'
import { parcelGlsl, parcelGlslFast, OCC_WORDS, type ParcelGlsl } from '../src/game/terrainArt.ts'

// ————————————————————————————————————————————————————————————————
// What the parcels cost per pixel (D5-3), counted the way the debt was
// counted: on the GLSL the material compiles, by hand — here by a counter
// that does what the hand did, so the count can be repeated by anyone:
//
//   node --experimental-strip-types --test test/terrainParcelCost.test.ts
//
// THE METHOD. Every arithmetic, comparison, logical and bit operator is one
// operation (compound assignments too, a ternary's select too, and BOTH of
// its arms are counted); every built-in call is one (smoothstep, fract,
// fwidth, texelFetch… and the scalar conversions float()/int()/uint()); a
// vecN constructor, an array index or a plain assignment is none; a call to
// one of the parcels' own functions costs its body. A vector operation is ONE
// operation, as the hand counted it. Branches: `if` costs its condition plus
// the more expensive arm (the worst pixel), unless the path says which arm
// runs; a `for` costs its trip count times its body (no early return). The
// pieces counted are the parcels' colour block and their light block (the
// spring water), with the functions they call — the same two pieces, legacy
// and fast, through the same counter.
//
// THE PATHS.
//   near  ("cinta cercana") — a ground pixel within the furrows' reach: every
//         branch at its worst (the pixel that pays most).
//   mid   — the same past `furrowFar` (70 u): furrows folded to their average.
//   far   ("cinta lejana") — a ground pixel the parcels do not draw: past the
//         250 u fade, inside the fence, at the crossing (pK = 0), and in the
//         fast text also a footprint as long as the longest cell.
//
// It is a count of the SOURCE operations, not of a driver's instructions: no
// desktop shader compiler with a statistics output is installed here (and the
// acta forbids installing one), and a mobile GPU's ISA is not a desktop's
// anyway. What it measures is what the hand count measured, so the two sides
// of the comparison are the same instrument.
// ————————————————————————————————————————————————————————————————

type Tok = { t: string; k: 'id' | 'num' | 'op' | 'p' }

function tokenize(src: string): Tok[] {
  const lines = src.split('\n').filter((l) => !/^\s*#(endif|else)\b/.test(l)).map((l) => (/^\s*#/.test(l) ? '' : l.replace(/\/\/.*$/, '')))
  const s = lines.join('\n')
  const out: Tok[] = []
  const re = /\s*(?:([A-Za-z_][A-Za-z0-9_]*)|(\d+\.\d*(?:e[+-]?\d+)?u?|\d*\.\d+(?:e[+-]?\d+)?|0x[0-9a-fA-F]+u?|\d+(?:e[+-]?\d+)?u?)|(<<=|>>=|<<|>>|<=|>=|==|!=|&&|\|\||\+=|-=|\*=|\/=|&=|\|=|\^=|[-+*/%<>=!&|^~?:])|([(){}\[\];,.]))/y
  let m: RegExpExecArray | null
  re.lastIndex = 0
  while (re.lastIndex < s.length && (m = re.exec(s))) {
    if (m[1]) out.push({ t: m[1], k: 'id' })
    else if (m[2]) out.push({ t: m[2], k: 'num' })
    else if (m[3]) out.push({ t: m[3], k: 'op' })
    else if (m[4]) out.push({ t: m[4], k: 'p' })
    else break
  }
  return out
}

const BUILTINS = new Set([
  'abs', 'min', 'max', 'clamp', 'mix', 'step', 'smoothstep', 'fract', 'floor', 'ceil', 'mod', 'sqrt', 'pow', 'exp',
  'length', 'distance', 'dot', 'normalize', 'cross', 'fwidth', 'dFdx', 'dFdy', 'texture2D', 'texture', 'texelFetch',
  'float', 'int', 'uint', 'inverseTransformDirection', 'sRGBTransferEOTF',
])
const FREE_CTORS = new Set(['vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'uvec2', 'bvec2'])
const TYPES = new Set(['float', 'int', 'uint', 'bool', 'vec2', 'vec3', 'vec4', 'ivec2', 'void', 'const', 'out', 'in', 'uniform', 'varying'])
const COUNT_OPS = new Set(['+', '-', '*', '/', '%', '<', '>', '<=', '>=', '==', '!=', '&&', '||', '!', '&', '|', '^', '~', '<<', '>>', '?', '+=', '-=', '*=', '/=', '&=', '|=', '^=', '<<=', '>>='])

/** Which arm runs: 'short' = the else arm, with only the condition's first `&&` term evaluated (GLSL short-circuits). */
type Path = (cond: string) => 'then' | 'else' | 'max' | 'short'

class Counter {
  fns = new Map<string, Tok[]>()
  path: Path
  constructor(path: Path) {
    this.path = path
  }

  /** Records the user functions of a `common` block (name → body tokens). */
  learn(common: string) {
    const toks = tokenize(common)
    for (let i = 0; i < toks.length; i++) {
      if (TYPES.has(toks[i].t) && toks[i + 1]?.k === 'id' && toks[i + 2]?.t === '(') {
        let j = i + 2
        let depth = 0
        for (; j < toks.length; j++) {
          if (toks[j].t === '(') depth++
          else if (toks[j].t === ')' && --depth === 0) break
        }
        if (toks[j + 1]?.t !== '{') continue
        const end = this.match(toks, j + 1)
        this.fns.set(toks[i + 1].t, toks.slice(j + 2, end))
        i = end
      }
    }
  }

  match(toks: Tok[], open: number): number {
    const o = toks[open].t
    const c = o === '{' ? '}' : o === '(' ? ')' : ']'
    let depth = 0
    for (let j = open; j < toks.length; j++) {
      if (toks[j].t === o) depth++
      else if (toks[j].t === c && --depth === 0) return j
    }
    throw new Error('unbalanced ' + o)
  }

  /** Cost of an expression (tokens with no statements in them). */
  expr(toks: Tok[]): number {
    let n = 0
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i]
      if (tk.k === 'op' && COUNT_OPS.has(tk.t)) {
        // A minus that only spells a negative literal is not an operation.
        if (tk.t === '-' && toks[i + 1]?.k === 'num' && (i === 0 || ['(', ',', '=', '?', ':'].includes(toks[i - 1].t) || (toks[i - 1].k === 'op' && toks[i - 1].t !== ')'))) continue
        n++
      } else if (tk.k === 'id' && toks[i + 1]?.t === '(') {
        if (this.fns.has(tk.t)) n += this.block(this.fns.get(tk.t)!)
        else if (BUILTINS.has(tk.t)) n++
        else if (!FREE_CTORS.has(tk.t) && !TYPES.has(tk.t)) throw new Error('unknown call ' + tk.t)
      }
    }
    return n
  }

  /** Cost of a statement list. */
  block(toks: Tok[]): number {
    let n = 0
    let i = 0
    while (i < toks.length) {
      const r = this.statement(toks, i)
      n += r.cost
      i = r.next
    }
    return n
  }

  statement(toks: Tok[], i: number): { cost: number; next: number } {
    const tk = toks[i]
    if (tk.t === '{') {
      const end = this.match(toks, i)
      return { cost: this.block(toks.slice(i + 1, end)), next: end + 1 }
    }
    if (tk.t === 'if') {
      const ce = this.match(toks, i + 1)
      const cond = toks.slice(i + 2, ce)
      const condText = cond.map((x) => x.t).join(' ')
      const a = this.statement(toks, ce + 1)
      let b = { cost: 0, next: a.next }
      if (toks[a.next]?.t === 'else') b = this.statement(toks, a.next + 1)
      const way = this.path(condText)
      const arm = way === 'then' ? a.cost : way === 'else' || way === 'short' ? b.cost : Math.max(a.cost, b.cost)
      let condCost = this.expr(cond)
      if (way === 'short') {
        let depth = 0
        const k = cond.findIndex((x) => (x.t === '(' ? (depth++, false) : x.t === ')' ? (depth--, false) : depth === 0 && x.t === '&&'))
        if (k > 0) condCost = this.expr(cond.slice(0, k)) + 1
      }
      return { cost: condCost + arm, next: b.next }
    }
    if (tk.t === 'for') {
      const he = this.match(toks, i + 1)
      const head = toks.slice(i + 2, he)
      const semi = head.findIndex((x) => x.t === ';')
      const semi2 = head.findIndex((x, k) => k > semi && x.t === ';')
      const lim = head.slice(semi + 1, semi2)
      const trips = Number(lim[lim.length - 1].t)
      const body = this.statement(toks, he + 1)
      return { cost: this.expr(head.slice(0, semi)) + trips * (this.expr(lim) + this.expr(head.slice(semi2 + 1)) + body.cost), next: body.next }
    }
    let j = i
    let depth = 0
    for (; j < toks.length; j++) {
      if (toks[j].t === '(' || toks[j].t === '[') depth++
      else if (toks[j].t === ')' || toks[j].t === ']') depth--
      else if (toks[j].t === ';' && depth === 0) break
    }
    const body = toks.slice(tk.t === 'return' ? i + 1 : i, j)
    return { cost: this.expr(body), next: j + 1 }
  }
}

const PATHS: Record<'near' | 'mid' | 'far', Path> = {
  near: () => 'max',
  mid: (c) => (/pDist < 70/.test(c) ? 'else' : 'max'),
  far: (c) => (/^pK > 0\.0( |$)/.test(c) ? 'else' : /^terrWater > 0\.0$/.test(c) ? 'else' : 'max'),
}

/**
 * One pixel of each family, near (within the furrows' reach), in the ribbon's worst row (row 1 next to
 * row 0's depth). The arms are chosen by the conditions' text, legacy and fast alike; a lot's or a
 * meadow's `isPaddy && terrPOcc(…)` in the legacy text short-circuits (only the first term runs).
 */
export type Family = 'asphalt' | 'gravel' | 'meadow' | 'field' | 'paddy'
export const FAMILIES: readonly Family[] = ['asphalt', 'gravel', 'meadow', 'field', 'paddy']

function familyPath(f: Family, interior = false): Path {
  const lot = f === 'asphalt' || f === 'gravel'
  const rules: [RegExp, ReturnType<Path>][] = [
    // fast
    [/^pK > 0\.0 && pFm/, 'then'],
    [/^pLat < \d/, 'then'],
    [/^pK > 0\.0$/, 'then'],
    [/^pLot && fm </, lot ? 'then' : 'short'],
    [/^! pLot && fo < [\d.]+ && pMin </, f === 'paddy' ? 'then' : 'else'],
    [/^pLot$/, 'else'],
    [/^fo < [\d.]+ && ! isPaddy$/, 'short'],
    [/^isPaddy$/, f === 'paddy' ? 'then' : 'else'],
    [/^terrPOcc/, 'else'],
    [/^pLot \|\|/, 'else'],
    [/^pKind >= 0$/, lot ? 'then' : 'else'],
    [/^pKind == 0 && pEC/, f === 'asphalt' ? 'then' : 'short'],
    [/^pKind <= 1 && pEC/, lot ? 'then' : 'short'],
    [/^pKind == 0$/, f === 'asphalt' ? 'then' : 'else'],
    [/^isPaddy && pFlat >= 1\.0$/, f === 'paddy' ? 'then' : 'short'],
    // legacy
    [/^pLat < d0$/, 'else'],
    [/^pMinW > 0\.5 && fm >=/, lot ? 'else' : 'short'],
    [/^isPaddy && terrPOcc/, f === 'paddy' ? 'else' : 'short'],
    [/^isAsph && pMinW/, f === 'asphalt' ? 'then' : 'short'],
    [/^min \( ea/, interior ? 'then' : 'else'],
    // both
    [/^! isMeadow$/, f === 'meadow' ? 'else' : 'then'],
    [/^pDist < 70/, f === 'field' || f === 'paddy' ? 'then' : 'short'],
    [/^terrWater > 0\.0$/, f === 'paddy' ? 'then' : 'else'],
  ]
  return (c) => {
    for (const [re, way] of rules) if (re.test(c)) return way
    return 'max'
  }
}

export function parcelFamilyCost(gl: ParcelGlsl, f: Family, interior = false): number {
  const c = new Counter(familyPath(f, interior))
  c.learn(gl.common)
  return c.block(tokenize(gl.color)) + c.block(tokenize(gl.light))
}

export function parcelCost(gl: ParcelGlsl, path: keyof typeof PATHS): number {
  const c = new Counter(PATHS[path])
  c.learn(gl.common)
  return c.block(tokenize(gl.color)) + c.block(tokenize(gl.light))
}

const occ = new Uint32Array(OCC_WORDS)
occ[1] = 1
const SURFACES = [
  ['ribbon (embankment)', true],
  ['plane', false],
] as const

test('parcelas D5-3: el contador cuenta lo que el ojo cuenta (comprobación del instrumento)', () => {
  const c = new Counter(PATHS.near)
  c.learn('float f(float a) { return a * 2.0 + 1.0; }')
  assert.equal(c.block(tokenize('float x = f(y) - 0.5; vec3 v = vec3(1.0, -2.0, 3.0) * smoothstep(0.0, 1.0, x);')), 2 + 1 + 1 + 1)
  assert.equal(c.block(tokenize('if (a > 0.0) { x = y * z + w; } else { x = 1.0; }')), 1 + 2)
  assert.equal(c.block(tokenize('x = a < b ? c + d : e;')), 3)
  const far = new Counter(PATHS.far)
  assert.equal(far.block(tokenize('if (pK > 0.0) { x = y * z + w; }')), 1)
})

/** The whole table, legacy → fast, as the report quotes it (and the test prints it). */
export function parcelCostTable(): string[] {
  const rows: string[] = []
  for (const [name, emb] of SURFACES) {
    const legacy = parcelGlsl(emb, false, occ)
    for (const lots5 of [false, true]) {
      const fast = parcelGlslFast(emb, false, lots5)
      const fam = FAMILIES.map((f) => `${f} ${parcelFamilyCost(legacy, f, true)}→${parcelFamilyCost(fast, f, true)} (畦 ${parcelFamilyCost(legacy, f, false)}→${parcelFamilyCost(fast, f, false)})`).join(' · ')
      rows.push(
        `${name.padEnd(20)} lots=${lots5 ? 'on    ' : 'legacy'} peor ${parcelCost(legacy, 'near')}→${parcelCost(fast, 'near')}` +
          ` · más allá de 70 u ${parcelCost(legacy, 'mid')}→${parcelCost(fast, 'mid')} · lejana ${parcelCost(legacy, 'far')}→${parcelCost(fast, 'far')}` +
          ` · por familia, interior (y 畦): ${fam}`,
      )
    }
  }
  return rows
}

test('parcelas D5-3: el fragmento rápido cuesta menos que el de hoy en cada familia y ≤ 40 en la cinta lejana', () => {
  console.log('operaciones por píxel, legacy → rápido (método en la cabecera de este fichero)\n' + parcelCostTable().join('\n'))
  for (const lite of [false, true]) {
    for (const [name, emb] of SURFACES) {
      const legacy = parcelGlsl(emb, lite, occ)
      for (const lots5 of [false, true]) {
        const fast = parcelGlslFast(emb, lite, lots5)
        // The far ribbon (nothing drawn): the acta's ≤ 40.
        assert.ok(parcelCost(fast, 'far') <= 40, `${name} lejana ${parcelCost(fast, 'far')}`)
        // Every family pays less than today on a cell's interior (most of the ground), with the declared
        // change on too (its stalls, ropes, grain, seedlings and value per lot included). On its 畦 /
        // joint (a pixel the line reaches) too with lots=legacy; with lots=on such a pixel may pay up
        // to 8 % more than today (the turned furrows and the urban rule's test), and the table prints it.
        for (const f of FAMILIES) {
          for (const interior of [false, true]) {
            const a = parcelFamilyCost(legacy, f, interior)
            const b = parcelFamilyCost(fast, f, interior)
            const ok = interior || !lots5 ? b < a : b <= 1.08 * a
            assert.ok(ok, `${name} ${f} ${interior ? 'interior' : 'borde'} lots5=${lots5} lite=${lite}: ${a} → ${b}`)
          }
        }
        // And the worst pixel of all (every branch at its worst), within the furrows' reach and past
        // it, never above today's: with lots=legacy and with lots=on (the review of D5-3: the declared
        // change once cost MORE than today there, 366 → 438).
        for (const path of ['near', 'mid'] as const) {
          assert.ok(parcelCost(fast, path) <= parcelCost(legacy, path), `${name} ${path} lots5=${lots5} lite=${lite}: ${parcelCost(legacy, path)} → ${parcelCost(fast, path)}`)
        }
      }
    }
  }
})

test('parcelas D5-3: el texto rápido no depende del mundo (ni tabla en el texto ni nada que cambie con la semilla)', () => {
  for (const [, emb] of SURFACES) {
    for (const lots5 of [false, true]) {
      const g = parcelGlslFast(emb, false, lots5)
      const all = g.common + g.color + g.light
      assert.ok(!all.includes('TERR_P_OCC') && all.includes('texelFetch(uTerrPOcc'))
      // Exactly one terrPRib call on the ribbon (the legacy text had two).
      if (emb) assert.equal(g.color.split('terrPRib(').length - 1, 1)
      // The occupancy lookup only for a paddy candidate.
      assert.ok(g.color.includes('pMin < 0.300000) isPaddy = !terrPOcc(terrPKey(pRow, int(pCell)));'))
    }
  }
})
