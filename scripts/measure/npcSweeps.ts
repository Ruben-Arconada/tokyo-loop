// The four long sweeps of the street's life, whole — a MEASURE, not a test (AGENTS.md, «Personajes», regla 12).
//
//   node --experimental-strip-types scripts/measure/npcSweeps.ts [aside|noside|home|shuttle|all] [--cases]
//
// npcLife.test.ts runs the same bodies (test/support/npcSweeps.ts) on the minimal cases that fail without each
// guard; this runs every case the tests used to run and checks it against the tests' original thresholds.
// `--cases` prints each case's own numbers too (to choose the minimal cases against a mutant of a guard).
// Prints one JSON line per sweep (and per case) and exits 1 if a sweep breaks its thresholds.
import {
  ASIDE_ALL,
  ASIDE_EASE_MAX,
  HOME_ALL,
  NO_SIDE_ALL,
  SHUTTLE_ALL,
  sweepAside,
  sweepHome,
  sweepNoSide,
  sweepShuttle,
} from '../../test/support/npcSweeps.ts'

const which = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'all'
const perCase = process.argv.includes('--cases')
let bad = 0
const report = (sweep: string, cases: number, ms: number, result: object, broken: string[]) => {
  if (broken.length) bad++
  console.log(JSON.stringify({ sweep, cases, s: +(ms / 1000).toFixed(1), ok: broken.length === 0, broken, ...result }))
}
const run = <C, R extends object>(name: string, all: readonly C[], sweep: (c: readonly C[]) => R, check: (r: R) => string[]) => {
  if (which !== 'all' && which !== name) return
  if (perCase)
    for (const c of all) {
      const r = sweep([c])
      console.log(JSON.stringify({ sweep: name, case: c, broken: check(r).filter((b) => !b.startsWith('~')), ...r }))
    }
  const t0 = performance.now()
  const r = sweep(all)
  report(name, all.length, performance.now() - t0, r, check(r))
}

// (A check starting with «~» is a count that says the sweep saw enough; one case alone is not held to it.)
run('aside', ASIDE_ALL, sweepAside, (r) => [
  ...(r.pairs > 1000 && r.asideMoves > 1000 ? [] : ['~encuentros/pasos']),
  ...(r.pausedAside > 0 ? [] : ['~nadie parado se aparta']),
  ...(r.closest >= 0.55 ? [] : [`adulto a ${r.closest.toFixed(2)} u de un niño`]),
  ...(r.maxEase <= ASIDE_EASE_MAX ? [] : [`paso a un lado de ${r.maxEase.toFixed(3)} u`]),
  ...(r.maxJump <= ASIDE_EASE_MAX + 1e-3 ? [] : [`salto de ${r.maxJump.toFixed(3)} u`]),
  ...(r.wrongSide === 0 ? [] : [`${r.wrongSide} hacia un lado no validado`]),
  ...(r.stillSlides === 0 ? [] : [`${r.stillSlides} deslizándose`]),
  ...(r.stillSteps > 100 ? [] : ['~pasos de quien estaba quieto']),
])
run('noside', NO_SIDE_ALL, sweepNoSide, (r) => [
  ...(r.pairs > 1000 && r.turns > 100 ? [] : ['~encuentros/vueltas']),
  ...(r.closest >= 0.55 ? [] : [`adulto a ${r.closest.toFixed(2)} u de un niño`]),
  ...(r.rapid === 0 ? [] : [`${r.rapid} vueltas en < 0,5 s`]),
])
run('home', HOME_ALL, sweepHome, (r) => [
  ...(r.watched >= 10 ? [] : ['~filas vigiladas']),
  ...(r.watched === 0 || r.gone / r.watched >= 0.66 ? [] : [`${r.gone} de ${r.watched} se van`]),
])
run('shuttle', SHUTTLE_ALL, sweepShuttle, (r) => [
  ...(r.groupsSeen > 20000 ? [] : ['~fotogramas de filas a la vista']),
  ...(r.turnsMax <= 1 ? [] : [`${r.turnsMax} medias vueltas en 30 s`]),
  ...(r.resumed >= 5 ? [] : ['~filas que vuelven tras esperar']),
])
process.exit(bad ? 1 : 0)
