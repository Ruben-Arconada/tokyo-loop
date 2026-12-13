import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { skipRefreshesScore } from '../src/game/skipScore.ts'

// ————————————————————————————————————————————————————————————————
// A skip that cost 0 points left «🔥xN» on the HUD: onMissed zeroed the
// streak but only published the score when there was a penalty. A stand-in
// for onMissed + commitScore + UI.setScore (whose 'bump' pulses the chip),
// then the wiring, read from source.
// ————————————————————————————————————————————————————————————————

class Hud {
  streak = 0
  bumps = 0
  setScore(_score: number, _best: number, streak: number) {
    this.streak = streak
    this.bumps++
  }
  flame() {
    return this.streak >= 2 ? `🔥x${this.streak}` : '' // UI.paintBest
  }
}

function skip(hud: Hud, streakBefore: number, penalty: number) {
  // onMissed, in Game's order
  const perfectStreak = 0
  if (skipRefreshesScore(penalty, streakBefore)) hud.setScore(0, 0, perfectStreak)
}

test('racha de 4 y salto sin penalización: la llama se va del HUD', () => {
  const hud = new Hud()
  hud.setScore(0, 0, 4)
  assert.equal(hud.flame(), '🔥x4')
  skip(hud, 4, 0)
  assert.equal(hud.flame(), '')
  assert.equal(hud.streak, 0)
})

test('salto con penalización: se publica como siempre, con o sin racha', () => {
  assert.equal(skipRefreshesScore(3, 0), true)
  assert.equal(skipRefreshesScore(3, 5), true)
})

test('salto que no cambia nada del marcador (sin puntos y sin racha): no hace latir el chip', () => {
  const hud = new Hud()
  hud.setScore(0, 0, 0)
  skip(hud, 0, 0)
  assert.equal(hud.bumps, 1)
})

test('cableado: onMissed guarda la racha antes de ponerla a 0 y publica según skipRefreshesScore', () => {
  const src = readFileSync(new URL('../src/game/Game.ts', import.meta.url), 'utf8')
  assert.match(src, /import \{ skipRefreshesScore \} from '\.\/skipScore'/)
  const from = src.indexOf('onMissed: (idx) => {')
  const block = src.slice(from, src.indexOf('onDoorsOpen:', from))
  const before = block.indexOf('const streakBefore = this.perfectStreak')
  const zero = block.indexOf('this.perfectStreak = 0')
  assert.ok(before > 0 && zero > before, 'the streak is read before it is zeroed')
  assert.match(block, /if \(skipRefreshesScore\(penalty, streakBefore\)\) this\.commitScore\(\)/)
  // The only commitScore of the skip is that one: not inside the penalty branch any more.
  assert.equal(block.match(/this\.commitScore\(\)/g)?.length, 1)
})
