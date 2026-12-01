import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { WIDE_HUD_CLASS, paintWideHud, refitToHud, wideHudActive } from '../src/ui/cabViewHud.ts'

// D5-H (Lena): the wide cab view lays the HUD out around the desk it frames.
// The classic view (the default), the outside cameras and `?hud=legacy` must
// keep 0.2.4's HUD exactly — the classic lens is fitted to the HUD's rects,
// so a moved chip there is a moved picture.

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const block = css.slice(css.indexOf('Wide cab view: the HUD around the desk'))

test('el diseño amplio solo cuando la lente amplia enmarca de verdad la cabina', () => {
  assert.equal(wideHudActive('wide', 'cab', false), true)
  // The view the player asked for is not enough: ?frame=legacy keeps 0.2.3's
  // lens whatever the preference, and the outside cameras have their own.
  assert.equal(wideHudActive('wide', 'cab', true), false)
  assert.equal(wideHudActive('wide', 'exterior', false), false)
  assert.equal(wideHudActive('wide', 'platform', false), false)
  for (const cam of ['cab', 'exterior', 'platform'] as const) assert.equal(wideHudActive('classic', cam, false), false)
})

const fakeRoot = () => {
  const on = new Set<string>()
  return { on, classList: { contains: (n: string) => on.has(n), toggle: (n: string, f?: boolean) => (f ? on.add(n) : on.delete(n), !!f) } }
}

test('pintar la clase la pone y la quita en el elemento raíz, y dice si cambió', () => {
  const root = fakeRoot()
  assert.equal(paintWideHud(root, true), true)
  assert.ok(root.on.has(WIDE_HUD_CLASS))
  assert.equal(paintWideHud(root, true), false)
  assert.equal(paintWideHud(root, false), true)
  assert.equal(root.on.size, 0)
  assert.equal(paintWideHud(root, false), false)
})

// A5-H (H4): when the wide solver finds no lens, Game falls back to the
// classic one and must be able to take the wide layout away with it.
test('la vista EFECTIVA que informa Game quita el diseño amplio, nunca lo concede', () => {
  assert.equal(wideHudActive('wide', 'cab', false, null), true)
  assert.equal(wideHudActive('wide', 'cab', false, 'wide'), true)
  assert.equal(wideHudActive('wide', 'cab', false, 'classic'), false)
  // A 'wide' report cannot override a classic preference, another camera or ?frame=legacy.
  assert.equal(wideHudActive('classic', 'cab', false, 'wide'), false)
  assert.equal(wideHudActive('wide', 'exterior', false, 'wide'), false)
  assert.equal(wideHudActive('wide', 'cab', true, 'wide'), false)
})

// The sequence the integrator puts in Game.applyProjection (A5-H hand-over):
// forget the report, measure the HUD laid out for the view ASKED for, solve,
// report what the lens is, and when that took the layout away measure once
// more and solve the classic lens against the classic HUD. The solver below
// finds a wide lens only against the classic HUD's rects — the worst case
// the review named (the wide layout itself is what makes the wide lens
// impossible). It must neither oscillate between refits nor leave a lens
// fitted to a HUD that is no longer on screen.
test('una caída a la lente clásica se resuelve en un re-encaje acotado y estable, sin oscilar', () => {
  const root = fakeRoot()
  let effective: 'classic' | 'wide' | null = null
  const setEffective = (v: 'classic' | 'wide' | null) => {
    effective = v
    return paintWideHud(root, wideHudActive('wide', 'cab', false, effective))
  }
  const measure = () => (root.on.has(WIDE_HUD_CLASS) ? 'wide-hud' : 'classic-hud')
  let solves = 0
  const solve = (hud: string, view?: 'classic') => {
    solves++
    return { view: view === 'classic' || hud === 'wide-hud' ? ('classic' as const) : ('wide' as const), fittedTo: hud }
  }
  // The SAME function Game.applyProjection runs (cabViewHud.refitToHud), not a copy of its steps.
  const refit = () =>
    refitToHud({
      setEffective,
      measure: () => ({ mode: 'cab' as const, hud: measure() }),
      solve: (input, forceClassic) => solve(input.hud, forceClassic ? 'classic' : undefined),
    }).framing
  setEffective(null)
  for (let i = 0; i < 4; i++) {
    solves = 0
    const f = refit()
    assert.equal(f.view, 'classic')
    assert.equal(f.fittedTo, 'classic-hud', 'la lente clásica se ajusta a SU HUD, no al amplio')
    assert.equal(root.on.has(WIDE_HUD_CLASS), false)
    assert.ok(solves <= 2)
  }
  // Where the wide lens IS found: one solve, and the class stays.
  setEffective(null)
  assert.equal(measure(), 'wide-hud')
  assert.equal(setEffective('wide'), false)
  assert.ok(root.on.has(WIDE_HUD_CLASS))
})

test('UI repinta la clase con la vista, con la cámara y antes de que Game vuelva a medir el HUD', () => {
  const src = readFileSync(new URL('../src/ui/UI.ts', import.meta.url), 'utf8')
  // Registered in UI's constructor, which runs before Game adds its own
  // CAB_VIEW_EVENT listener (the lens is re-solved from the HUD's rects). A
  // change of view or camera voids Game's last report of the view in force.
  const ctor = src.slice(src.indexOf('constructor(mount: HTMLElement'), src.indexOf('this.buildHud()'))
  assert.match(ctor, /addEventListener\(CAB_VIEW_EVENT, \(\) => this\.setEffectiveCabView\(null\)\)/)
  // Game.setCameraMode calls ui.setCameraMode before it re-solves the lens.
  const setCam = src.slice(src.indexOf('  setCameraMode(mode: CameraMode) {'))
  assert.match(setCam.slice(0, setCam.indexOf('\n  }')), /this\.setEffectiveCabView\(null\)/)
  assert.match(src, /wideHudActive\(getCabView\(\), this\.cameraMode, GFX\.frame === 'legacy', this\.effectiveCabView\)/)
  // The public entry Game reports through: stores the view and repaints.
  const at = src.indexOf('  setEffectiveCabView(view: CabView | null): boolean {')
  assert.ok(at >= 0, 'falta UI.setEffectiveCabView')
  const body = src.slice(at, src.indexOf('\n  }', at))
  assert.match(body, /this\.effectiveCabView = view/)
  assert.match(body, /return this\.paintWideHud\(\)/)
})

test('cada regla del bloque D5-H cuelga de :root.hud-rc.cabview-wide, también las de 4:3', () => {
  assert.ok(block.length > 0, 'falta el bloque de la vista amplia en style.css')
  const queries = [...block.matchAll(/@media ([^{]+)\{/g)]
  assert.ok(queries.length >= 3)
  for (const m of queries) {
    const body = block.slice(m.index! + m[0].length)
    const rules = body.slice(0, body.indexOf('\n}'))
    const selectors = rules.replace(/\/\*[\s\S]*?\*\//g, '').match(/^\s*[^\s}][^{}]*\{/gm) ?? []
    assert.ok(selectors.length > 0, `consulta vacía: ${m[1]}`)
    for (const sel of selectors) {
      for (const one of sel.replace(/\{\s*$/, '').split(',')) {
        assert.match(one.trim(), /^:root\.hud-rc\.cabview-wide\b/, `regla fuera de :root.hud-rc.cabview-wide en «${m[1].trim()}»: ${one.trim()}`)
      }
    }
  }
})

// ——— A5-H: the overlaps the review measured on the integrated build ———

/** The body of the first `@media` of the D5-H block whose query contains every given piece. */
const mediaBody = (...pieces: string[]) => {
  for (const m of block.matchAll(/@media ([^{]+)\{/g)) {
    if (!pieces.every((p) => m[0].includes(p))) continue
    const body = block.slice(m.index! + m[0].length)
    return body.slice(0, body.indexOf('\n}'))
  }
  throw new Error(`no @media with ${pieces.join(' + ')}`)
}
/** The declarations of every rule whose selector list is exactly `sel`, in `body`, comments out. */
const ruleOf = (body: string, sel: string) => {
  const clean = body.replace(/\/\*[\s\S]*?\*\//g, '')
  let out = ''
  for (let i = clean.indexOf(sel + ' {'); i >= 0; i = clean.indexOf(sel + ' {', i + 1)) {
    if (i > 0 && !/\n\s*$/.test(clean.slice(0, i))) continue
    out += clean.slice(clean.indexOf('{', i) + 1, clean.indexOf('}', i)) + ';'
  }
  assert.ok(out, `falta la regla ${sel}`)
  return out
}
const BASE = css.slice(0, css.indexOf('Wide cab view: the HUD around the desk'))
/** A top-level rule of the base sheet (no media query). */
const baseRule = (sel: string) => {
  const i = BASE.indexOf('\n' + sel + ' {')
  assert.ok(i >= 0, `falta ${sel} en la base`)
  return BASE.slice(BASE.indexOf('{', i) + 1, BASE.indexOf('}', i)).replace(/\/\*[\s\S]*?\*\//g, '') + ';'
}
const decl = (rule: string, prop: string) => {
  const m = rule.match(new RegExp(`(?:^|[;{\\s])${prop}:\\s*([^;]+);`))
  assert.ok(m, `falta ${prop}`)
  return m![1].trim()
}
/** A `right` of px and spacing tokens, with the safe area at 0 (the 640×480 window has none). */
const SPACE: Record<string, number> = { '--space-2': 8, '--space-3': 12, '--safe-right': 0, '--safe-left': 0 }
const px = (expr: string) =>
  expr.replace(/^calc\(|\)$/g, '').split('+').map((t) => t.trim()).reduce((sum, t) => {
    const v = t.match(/^var\((--[\w-]+)\)$/)
    if (v) {
      assert.ok(v[1] in SPACE, `token desconocido ${v[1]}`)
      return sum + SPACE[v[1]]
    }
    const n = t.match(/^(\d+(?:\.\d+)?)px$/)
    assert.ok(n, `término no medible: ${t}`)
    return sum + Number(n![1])
  }, 0)

test('H3 · 4:3: vista y sonido nunca caen en el carril de la palanca CLÁSICA, la que vuelve al salir de cabina', () => {
  assert.match(css, /--space-2: 8px;/)
  // The classic lever at this size: .controller's right, the rail's width.
  const railRight = px(decl(baseRule('.controller'), 'right'))
  const railW = px(decl(baseRule('.controller-track'), 'width'))
  assert.equal(railRight + railW, 64)
  const body = mediaBody('max-aspect-ratio: 1499/1000')
  for (const chip of ['.mute-chip', '.cam-chip']) {
    // A chip anchored by `right` has its box's right edge at W - right, and grows leftwards.
    const right = px(decl(ruleOf(body, `:root.hud-rc.cabview-wide ${chip}`), 'right'))
    assert.ok(right > railRight + railW, `${chip}: borde derecho en W-${right}, sobre el carril clásico (W-${railRight + railW}…W-${railRight})`)
  }
  const muteRight = px(decl(ruleOf(body, ':root.hud-rc.cabview-wide .mute-chip'), 'right'))
  const camRight = px(decl(ruleOf(body, ':root.hud-rc.cabview-wide .cam-chip'), 'right'))
  assert.equal(camRight, muteRight + 44 + 8, 'el chip de vista, un hueco a la izquierda del de sonido (44 px)')
})

test('H2 · 4:3: el aviso de adherencia va en la línea de debajo de carga y puntuación, y las tostadas debajo de él', () => {
  const body = mediaBody('max-aspect-ratio: 1499/1000')
  const stack = ruleOf(body, ':root.hud-rc.cabview-wide .hud-left-stack')
  assert.equal(decl(stack, 'height'), '52px')
  const stackTop = decl(stack, 'top')
  const rail = ruleOf(body, ':root.hud-rc.cabview-wide .rail-chip')
  const top = decl(rail, 'top')
  assert.equal(top, stackTop.replace(/\)$/, ' + 52px + var(--space-2))'))
  assert.doesNotMatch(rail, /translateX|left: 50%/)
  assert.equal(decl(ruleOf(body, ':root.hud-rc.cabview-wide .hud-left-stack > .score-chip'), 'height'), '52px')
  const toast = decl(ruleOf(body, ':root.hud-rc.cabview-wide .toast, :root.hud-rc.cabview-wide .probe-progress'), 'top')
  assert.equal(toast, top.replace(/\)$/, ' + 24px + var(--space-2))'))
})

test('H1 · móvil apaisado: la línea de carga y puntuación tiene tope antes de la fila de puertas y recorta con puntos suspensivos', () => {
  const body = mediaBody('min-aspect-ratio: 3/2) {')
  const stack = ruleOf(body, ':root.hud-rc.cabview-wide .hud-left-stack')
  assert.doesNotMatch(stack, /max-width:\s*none/)
  assert.match(decl(stack, 'max-width'), /var\(--wide-row-end\)/)
  // The row it stops short of — E-brake slot, door, gap, speed, (gap, notch
  // chip with a mouse) — from the numbers the hud-rc block gives them.
  assert.match(decl(stack, '--wide-row-end'), /64px \+ 112px \+ 6px \+ 98px \+ 6px \+ 48px\)$/)
  assert.match(css, /\.hud-rc \.door-btn \{ min-width: 112px;/)
  assert.match(css, /\.hud-rc \.hud-bottom \{ gap: 6px; \}/)
  assert.match(decl(baseRule('.hud-bottom'), 'left'), /64px/)
  // On touch the notch chip is not drawn and the row ends at the speed chip.
  const touch = mediaBody('min-aspect-ratio: 3/2) and (pointer: coarse)')
  assert.match(decl(ruleOf(touch, ':root.hud-rc.cabview-wide .hud-left-stack'), '--wide-row-end'), /98px\)$/)
  // The labels cut again.
  const labels = ruleOf(body, ':root.hud-rc.cabview-wide .occupancy-label, :root.hud-rc.cabview-wide .score-best')
  for (const d of ['min-width: 0', 'overflow: hidden', 'text-overflow: ellipsis', 'white-space: nowrap']) assert.ok(labels.includes(d), d)
  // The score never gives way: the load chip leaves it a 96px floor.
  assert.match(decl(ruleOf(body, ':root.hud-rc.cabview-wide .hud-left-stack > .occupancy-chip'), 'max-width'), /- 96px\)$/)
  assert.match(ruleOf(body, ':root.hud-rc.cabview-wide .score-value'), /flex: none/)
})

test('Game ajusta la lente con refitToHud y recuerda los rects del HUD por diseño (amplio o clásico)', () => {
  const game = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  const at = game.indexOf('  private applyProjection(refit = false) {')
  const body = game.slice(at, game.indexOf('cam.fov = this.framing.fovY', at))
  assert.match(body, /refitToHud\(\{/)
  assert.match(body, /setEffective: \(view\) => this\.ui\?\.setEffectiveCabView\(view\) \?\? false/)
  assert.match(body, /solve: \(i, forceClassic\) => solveFraming\(forceClassic \? \{ \.\.\.i, view: 'classic' \} : i\)/)
  // Nothing of it outside a refit: the per-frame call passes refit = false.
  assert.match(body, /if \(refit\) \{/)
  // The cache of HUD rects is one layout's: a classic measurement is never handed to the wide solver.
  assert.match(game, /this\.hudGap\.wide === wide/)
  assert.match(game, /this\.hudGap = \{ w, h, wide, input \}/)
  // In another camera the report is «none»: the wide layout is the cab's only.
  let reported: unknown = 'unset'
  refitToHud({ setEffective: (v) => ((reported = v), false), measure: () => ({ mode: 'exterior' as const }), solve: () => ({ view: 'wide' as const }) })
  assert.equal(reported, null)
})

